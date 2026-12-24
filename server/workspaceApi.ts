import { createHmac } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { Hono } from 'hono'
import { z } from 'zod/mini'
import { commandSchema, roles, type Role } from '../src/domain/workspace.ts'
import { readOrder, DEMO_BUYER } from './catalog.ts'
import { sessions, sameSiteJson, smallBody } from './session.ts'
import { applyCommand, billFile, digest, initial, workspace } from './workflow.ts'
import type { WorkspaceStore } from './workspaceStore.ts'

type Config = { db: DatabaseSync; store: WorkspaceStore; secret: string; secure: boolean }
const command = z.strictObject({
  revision: z.int().check(z.nonnegative()),
  command: commandSchema,
})

export function workspaceApi({ db, store, secret, secure }: Config) {
  const routes = new Hono()
  const session = sessions(secret, secure, '-workspace')
  const key = (attempt: string) =>
    createHmac('sha256', secret)
      .update('work:853933:' + attempt)
      .digest('hex')
  const ticket = (id: string, role: Role) =>
    createHmac('sha256', secret)
      .update(id + ':' + role)
      .digest('hex')

  routes.get('/:role', async (c) => {
    const role = roles.safeParse(c.req.param('role'))
    if (!role.success) return c.notFound()
    const order = readOrder(db, DEMO_BUYER, '853933')
    if (!order) return c.notFound()
    const current = await session.read(c)
    const { attempt } = current ?? (await session.begin(c))
    const id = key(attempt)
    const record = current ? await store.read(id) : null
    return c.json(workspace(order, record?.state ?? initial(), role.data, ticket(id, role.data)))
  })

  routes.post('/:role', smallBody, sameSiteJson, async (c) => {
    const role = roles.safeParse(c.req.param('role'))
    if (!role.success) return c.notFound()
    const current = await session.read(c)
    if (!current) return c.json({ error: 'session_required' }, 401)
    const id = key(current.attempt)
    const proof = ticket(id, role.data)
    if (c.req.header('x-workspace-ticket') !== proof) return c.json({ error: 'invalid_role' }, 403)
    const body = command.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'invalid_command' }, 400)
    const { command: cmd, revision } = body.data
    if ((role.data === 'buyer') !== (cmd.action === 'answer'))
      return c.json({ error: 'forbidden' }, 403)
    const order = readOrder(db, DEMO_BUYER, '853933')
    if (!order) return c.notFound()
    const record = await store.read(id)
    const state = record?.state ?? initial()
    if (state.revision !== revision) return c.json({ error: 'stale_revision' }, 409)
    const next = await applyCommand(order, state, cmd, Date.now())
    if (!next) return c.json({ error: 'invalid_transition' }, 409)
    if (!(await store.save(id, record?.tag ?? null, next, current.expires)))
      return c.json({ error: 'stale_revision' }, 409)
    return c.json(workspace(order, next, role.data, proof))
  })

  routes.get('/invoices/:invoice/:filename', async (c) => {
    const current = await session.read(c)
    if (!current) return c.notFound()
    const item = await store.read(key(current.attempt))
    if (!item?.state.invoice) return c.notFound()
    const { invoice, sequence } = item.state
    if (
      c.req.param('invoice') !== `DEMO-853933-${sequence}` ||
      c.req.param('filename') !== billFile(sequence)
    )
      return c.notFound()
    const pdf = Buffer.from(invoice.pdf, 'base64')
    if (digest(pdf) !== invoice.digest) throw new Error('Нарушена целостность счёта')
    c.header('Content-Type', 'application/pdf')
    c.header('Content-Disposition', `attachment; filename="${billFile(sequence)}"`)
    c.header('Content-Length', String(pdf.byteLength))
    return c.body(new Uint8Array(pdf))
  })
  return routes
}
