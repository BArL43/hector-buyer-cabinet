import { afterEach, describe, expect, it, vi } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { createApi } from '../server/api'
import { localWorkspaces } from '../server/workspaceStore'
import { localAnswers, recordKey } from '../server/answers'
import { readDocument, readOrder } from '../server/catalog'
import { orderPath, viewSchema, documentUrl, type Scenario } from '../src/domain/scenarios'

const db = new DatabaseSync('.runtime/catalog.sqlite', { readOnly: true })
const replies = new DatabaseSync(':memory:')
const answers = localAnswers(replies)
const api = createApi({
  db,
  answers,
  store: localWorkspaces(replies),
  secure: true,
  secret: 'test-only-'.repeat(5),
})
const get = (path: string, cookie = '') => api.request(path, { headers: { cookie } })
const questionPath = orderPath + '?demo=question'
async function start() {
  const response = await get(questionPath)
  const header = response.headers.get('set-cookie')!
  const cookie = header.split(';')[0]!
  const view = viewSchema.parse(await response.json())
  return { header, cookie, attempt: view.attempt! }
}
const submit = (cookie: string, body: unknown, headers: Record<string, string> = {}) =>
  api.request(orderPath + '/clarification', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('Контракт кабинета', () => {
  it('проверка состояния читает каталог без создания сеанса', async () => {
    const result = await get('/api/health')
    expect(result.status).toBe(200)
    expect(await result.json()).toEqual({ status: 'ok' })
    expect(result.headers.has('set-cookie')).toBe(false)
  })
  it.each(['original', 'received', 'selection', 'question', 'paid', 'ready'] as Scenario[])(
    'выдаёт валидный ответ для %s',
    async (mode) => {
      const response = await get(orderPath + '?demo=' + mode)
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toContain('no-store')
      const data = viewSchema.parse(await response.json())
      expect(data.mode).toBe(mode)
      expect(Boolean(data.attempt)).toBe(mode === 'question')
      expect(data.payer.inn).toBe('0000000000')
      expect(data.items).toHaveLength(10)
      if (mode !== 'question') expect(response.headers.has('set-cookie')).toBe(false)
    },
  )
  it('не выдаёт заявку и счёт другой организации', async () => {
    expect(readOrder(db, 2, '853933')).toBeNull()
    expect(readDocument(db, 2, '853933', 'DEMO-853933', 'invoice-demo.pdf')).toBeNull()
    for (const path of [
      '/api/orders/853934',
      orderPath + '/invoices/other/invoice-demo.pdf',
      orderPath + '/invoices/DEMO-853933/order.json',
      '/api/admin',
    ])
      expect((await get(path)).status).toBe(404)
  })
  it('не принимает статус оплаты, сумму или неизвестный режим от покупателя', async () => {
    for (const demo of ['bogus', 'ready&demo=paid'])
      expect((await get(orderPath + '?demo=' + demo)).status).toBe(400)
    expect((await api.request(orderPath, { method: 'PATCH', body: '{}' })).status).toBe(404)
    const { cookie, attempt } = await start()
    const res = await submit(cookie, {
      action: 'answer',
      attempt,
      choice: 'pvc',
      paymentStatus: 'paid',
      amount: 10,
    })
    expect(res.status).toBe(400)
    expect(await (await get(orderPath)).json()).toMatchObject({
      bill: { payment: 'unpaid', amount: 13178600 },
    })
  })
  it.each(['invoice-demo.pdf', 'invoice-preview.png'] as const)(
    'сверяет файл %s побайтово и проверяет заголовки',
    async (filename) => {
      const path = documentUrl('DEMO-853933', filename)
      const r = await get(path)
      expect(r.status).toBe(200)
      expect(r.headers.get('content-type')).toBe(
        filename.endsWith('pdf') ? 'application/pdf' : 'image/png',
      )
      expect(r.headers.get('content-disposition')).toContain(
        filename.endsWith('pdf') ? 'attachment' : 'inline',
      )
      expect(
        Buffer.from(await r.arrayBuffer()).equals(readFileSync('data/materials/' + filename)),
      ).toBe(true)
      expect((await get(path + '?demo=paid')).status).toBe(404)
      expect((await get(path + '?demo=original&demo=ready')).status).toBe(404)
    },
  )
})

describe('Ответ по материалу тройника', () => {
  it('ограничивает cookie, отклоняет подмену и чужую попытку', async () => {
    const a = await start(),
      b = await start()
    expect(a.header).toMatch(/HttpOnly/i)
    expect(a.header).toMatch(/Secure/i)
    expect(a.header).toMatch(/SameSite=Strict/i)
    const data = { action: 'answer', attempt: a.attempt, choice: 'pvc' }
    expect((await submit('', data)).status).toBe(401)
    expect((await submit(a.cookie.replace(a.attempt, b.attempt), data)).status).toBe(401)
    expect((await submit(b.cookie, data)).status).toBe(409)
    expect((await submit(a.cookie, data, { origin: 'https://elsewhere.invalid' })).status).toBe(403)
    expect((await submit(a.cookie, data, { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await submit(a.cookie, data, { 'content-type': 'text/plain' })).status).toBe(415)
    expect((await submit(a.cookie, '{')).status).toBe(400)
    expect((await submit(a.cookie, 'x'.repeat(1100))).status).toBe(413)
    expect((await submit(a.cookie, { ...data, choice: 'unknown' })).status).toBe(400)
    expect(await answers.read(recordKey(a.attempt))).toBeNull()
  })
  it('принимает один ответ, сохраняет выбор и изолирует посетителей', async () => {
    const a = await start(),
      b = await start()
    const data = { action: 'answer', attempt: a.attempt, choice: 'other' }
    const first = await submit(a.cookie, data)
    expect(first.status).toBe(200)
    const saved = await first.json()
    expect(saved).toMatchObject({
      mode: 'question',
      answer: 'other',
      phase: 'selection',
      questionId: null,
      totals: { amount: 5018400 },
    })
    expect(await (await submit(a.cookie, data)).json()).toEqual(saved)
    expect(await (await get(questionPath, a.cookie)).json()).toEqual(saved)
    expect(await (await get(questionPath, b.cookie)).json()).toMatchObject({
      answer: null,
      phase: 'question',
    })
    expect(await (await get(orderPath, a.cookie)).json()).toMatchObject({
      answer: null,
      mode: 'original',
    })
  })
  it('при одновременных разных ответах только первый меняет состояние', async () => {
    const { cookie, attempt } = await start()
    const results = await Promise.all(
      ['pvc', 'other'].map((choice) => submit(cookie, { action: 'answer', choice, attempt })),
    )
    expect(results.map((r) => r.status).sort()).toEqual([200, 409])
    const accepted = await results.find((r) => r.ok)!.json()
    expect(await (await get(questionPath, cookie)).json()).toEqual(accepted)
  })
  it('повтор с начала меняет попытку, устаревшая вкладка не записывает в новую', async () => {
    const { cookie, attempt } = await start()
    const restart = { action: 'restart', attempt }
    expect((await submit(cookie, restart)).status).toBe(409)
    await submit(cookie, { action: 'answer', choice: 'pvc', attempt })
    const next = await submit(cookie, restart)
    expect(next.status).toBe(200)
    const updated = viewSchema.parse(await next.json())
    expect(updated.answer).toBeNull()
    expect(updated.attempt).not.toBe(attempt)
    const nextCookie = next.headers.get('set-cookie')!.split(';')[0]!
    expect((await submit(nextCookie, { action: 'answer', attempt, choice: 'pvc' })).status).toBe(
      409,
    )
  })
  it('через сутки старая попытка истекает', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const { cookie, attempt } = await start()
    vi.setSystemTime(Date.now() + 86_401_000)
    expect((await submit(cookie, { action: 'answer', choice: 'pvc', attempt })).status).toBe(401)
    expect(await (await get(questionPath, cookie)).json()).not.toMatchObject({ attempt })
  })
  it('сбой хранилища не ломает заявку и не подтверждает запись', async () => {
    const { cookie, attempt } = await start()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(answers, 'insert').mockRejectedValueOnce(new Error('internal'))
    const res = await submit(cookie, { action: 'answer', attempt, choice: 'pvc' })
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'unavailable' })
    expect((await get(orderPath)).status).toBe(200)
  })
})
