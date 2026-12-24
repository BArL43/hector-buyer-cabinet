import type { DatabaseSync } from 'node:sqlite'
import { Hono } from 'hono'
import { workspaceApi } from './workspaceApi.ts'
import type { WorkspaceStore } from './workspaceStore.ts'
import { sessions, smallBody, sameSiteJson } from './session.ts'
import { z } from 'zod/mini'
import { attemptId, answerChoice, scenarioName } from '../src/domain/scenarios.ts'
import { DEMO_BUYER, readDocument, readOrder } from './catalog.ts'
import { scenario } from './proposal.ts'
import { recordKey, type Answers } from './answers.ts'

type Config = {
  db: DatabaseSync
  answers: Answers
  store: WorkspaceStore
  secret: string
  secure: boolean
}
const root = '/api/orders/:order'
const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('answer'), attempt: attemptId, choice: answerChoice }),
  z.strictObject({ action: z.literal('restart'), attempt: attemptId }),
])

export function createApi({ db, answers, store, secret, secure }: Config) {
  const api = new Hono()
  const session = sessions(secret, secure)
  async function begin(c: import('hono').Context) {
    const { attempt } = await session.begin(c)
    return { attempt, answer: null }
  }

  api.use('*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store')
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('Cross-Origin-Resource-Policy', 'same-origin')
    c.header('X-Robots-Tag', 'noindex, nofollow')
    await next()
  })
  api.onError((error, c) => {
    // Не пишем в лог cookie, тело запроса, реквизиты или секреты хранилища.
    console.error('Cabinet API', c.req.method, error.name)
    return c.json({ error: 'unavailable' }, 503)
  })
  api.notFound((c) => c.json({ error: 'not_found' }, 404))
  api.get('/api/health', (c) => {
    const row = db
      .prepare('SELECT 1 FROM orders WHERE number=? AND buyer_id=?')
      .get('853933', DEMO_BUYER)
    return row ? c.json({ status: 'ok' }) : c.json({ status: 'unavailable' }, 503)
  })
  api.get(root, async (c) => {
    const mode = scenarioName.safeParse(c.req.query('demo') ?? 'original')
    if (!mode.success || (c.req.queries('demo')?.length ?? 0) > 1)
      return c.json({ error: 'invalid_scenario' }, 400)
    const order = readOrder(db, DEMO_BUYER, c.req.param('order'))
    if (!order) return c.notFound()
    if (mode.data !== 'question') return c.json(scenario(order, mode.data))
    const current = await session.read(c)
    const state = current
      ? { attempt: current.attempt, answer: await answers.read(recordKey(current.attempt)) }
      : await begin(c)
    return c.json(scenario(order, 'question', state))
  })

  api.post(`${root}/clarification` as const, smallBody, sameSiteJson, async (c) => {
    const order = readOrder(db, DEMO_BUYER, c.req.param('order'))
    if (!order) return c.notFound()
    const current = await session.read(c)
    if (!current) return c.json({ error: 'session_required' }, 401)
    const body = command.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'invalid_command' }, 400)
    const action = body.data
    if (current.attempt !== action.attempt) return c.json({ error: 'stale_attempt' }, 409)
    const key = recordKey(current.attempt)
    if (action.action === 'restart') {
      if (!(await answers.read(key))) return c.json({ error: 'not_answered' }, 409)
      return c.json(scenario(order, 'question', await begin(c)))
    }
    const accepted = await answers.insert(key, action.choice, current.expires)
    if (accepted !== action.choice) return c.json({ error: 'already_answered' }, 409)
    return c.json(scenario(order, 'question', { attempt: current.attempt, answer: accepted }))
  })

  api.get(`${root}/invoices/:invoice/:filename` as const, (c) => {
    const { order, invoice, filename } = c.req.param()
    const demos = c.req.queries('demo') ?? []
    if (demos.length > 1 || (demos.length === 1 && demos[0] !== 'original')) return c.notFound()
    const data = readDocument(db, DEMO_BUYER, order, invoice, filename)
    if (!data) return c.notFound()
    const pdf = filename === 'invoice-demo.pdf'
    c.header('Content-Type', pdf ? 'application/pdf' : 'image/png')
    c.header('Content-Disposition', pdf ? 'attachment; filename="invoice-demo.pdf"' : 'inline')
    c.header('Content-Length', String(data.byteLength))
    return c.body(data)
  })
  api.route('/api/workspace', workspaceApi({ db, store, secret, secure }))
  return api
}
