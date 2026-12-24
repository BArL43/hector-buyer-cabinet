import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { createApi } from '../server/api'
import { localAnswers, lifetime } from '../server/answers'
import { localWorkspaces } from '../server/workspaceStore'
import { documentUrl, orderPath, type Bill } from '../src/domain/scenarios'
import { priceInKopecks, workspaceSchema, type Role, type Workspace } from '../src/domain/workspace'

const db = new DatabaseSync('.runtime/catalog.sqlite', { readOnly: true })
const data = new DatabaseSync(':memory:')
const store = localWorkspaces(data)
const api = createApi({
  db,
  store,
  answers: localAnswers(data),
  secure: true,
  secret: 'demo-fixture'.repeat(4),
})
const route = '/api/workspace/'
const prices = { action: 'publish', offer: { material: 'pvc', price: 150000, term: 'fast' } }
let cookie: string
async function read(role: Role, token = cookie) {
  const r = await api.request(route + role, { headers: { cookie: token } })
  expect(r.status).toBe(200)
  expect(r.headers.get('cache-control')).toContain('no-store')
  const next = r.headers.get('set-cookie')?.split(';')[0]
  if (next) cookie = next
  return workspaceSchema.parse(await r.json())
}
function post(source: Workspace, command: unknown, role = source.role) {
  return api.request(route + role, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-workspace-ticket': source.ticket, cookie },
    body: JSON.stringify({ command, revision: source.revision }),
  })
}
async function change(source: Workspace, cmd: unknown) {
  const r = await post(source, cmd)
  expect(r.status).toBe(200)
  const model = workspaceSchema.parse(await r.json())
  expect(model.revision).toBe(source.revision + 1)
  return model
}
const download = (bill: Bill, token = cookie) =>
  api.request(documentUrl(bill.number, bill.file!.filename), { headers: { cookie: token } })
beforeEach(() => {
  cookie = ''
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('общий сеанс двух ролей не затрагивает исходную заявку и другие сеансы', async () => {
  const a = await read('manager')
  const original = (await api.request(orderPath)).text()
  expect(a.view.totals.amount).toBe(13178600)
  const question = await change(a, { action: 'ask' })
  expect((await post(question, prices)).status).toBe(409)
  const b = await read('buyer')
  expect(b.view.questionId).toBe(10)
  expect(b.history).toEqual([])
  await change(b, { action: 'answer', material: 'pp' })
  const updated = await read('manager')
  expect(updated.preference).toBe('pp')
  expect(updated.view.phase).toBe('selection')
  expect((await post(updated, prices)).status).toBe(409)
  const offer = await change(updated, {
    action: 'publish',
    offer: { material: 'pp', price: 175025, term: 'standard' },
  })
  expect(offer.view.items.at(-1)).toMatchObject({
    supplierSku: 'DEMO-010-B',
    lineTotalKopecks: 700100,
    shippingEta: '5-7 рабочих дней после оплаты',
  })
  const preview = await read('buyer')
  expect(preview.view.phase).toBe('ready')
  expect(preview.view.totals.amount).toBe(13878700)
  expect(preview.view.bill?.amount).toBe(13178600)
  expect(await (await api.request(orderPath)).text()).toEqual(await original)
  const guest = await read('buyer', '')
  expect(guest.view.totals.pending).toBe(1)
  expect(guest.preference).toBeNull()
})

it('создаёт отдельный PDF, блокирует изменение счёта и сохраняет байты после оплаты', async () => {
  const a = await read('manager')
  expect((await post(a, { action: 'issue' })).status).toBe(409)
  const ready = await change(a, prices)
  expect(ready.view.totals.amount).toBe(13778600)
  expect((await post(ready, { action: 'pay' })).status).toBe(409)
  const adjusted = await change(ready, {
    ...prices,
    offer: { material: 'pp', price: 9999999, term: 'unknown' },
  })
  const issued = await change(adjusted, { action: 'issue' })
  const bill = issued.view.bill!
  expect(bill.lineIds).toHaveLength(10)
  expect(bill.amount).toBe(53178596)
  expect(issued.view.items.at(-1)?.shippingEta).toBeNull()
  expect((await post(issued, prices)).status).toBe(409)
  expect((await post(issued, { action: 'issue' })).status).toBe(409)
  const response = await download(bill)
  expect(response.headers.get('content-type')).toBe('application/pdf')
  expect(response.headers.get('content-disposition')).toContain('invoice-853933-2.pdf')
  const file = Buffer.from(await response.arrayBuffer())
  expect(file.subarray(0, 5).toString()).toBe('%PDF-')
  expect(createHash('sha256').update(file).digest('hex')).toBe(bill.file?.sha256)
  expect((await download(bill, '')).status).toBe(404)
  const own = cookie
  await read('manager', '')
  expect((await download(bill)).status).toBe(404)
  cookie = own
  const paid = await change(issued, { action: 'pay' })
  expect((await read('buyer')).view.bill?.payment).toBe('paid')
  expect(Buffer.from(await (await download(bill)).arrayBuffer()).equals(file)).toBe(true)
  expect((await post(paid, { action: 'pay' })).status).toBe(409)
  const again = await change(paid, { action: 'reset' })
  expect(again.view.bill).toEqual(a.view.bill)
  expect(again.nextNumber).toBe('DEMO-853933-3')
  expect((await download(bill)).status).toBe(404)
})

it('проверяет роль, версию, цену, артикул и поля команды', async () => {
  const buyer = await read('buyer')
  const owner = await read('manager')
  expect((await post(buyer, prices)).status).toBe(403)
  expect((await post(buyer, prices, 'manager')).status).toBe(403)
  expect((await post(owner, { action: 'answer', material: 'pp' })).status).toBe(403)
  expect((await post(buyer, { action: 'answer', material: 'pvc' })).status).toBe(409)
  for (const invalid of [
    { price: 0 },
    { price: 1.2 },
    { price: 10_000_000 },
    { price: -20 },
    { term: 'yesterday' },
    { material: 'bogus' },
    { quantity: 0 },
    { paid: true },
  ]) {
    expect(
      (await post(owner, { action: 'publish', offer: { ...prices.offer, ...invalid } })).status,
    ).toBe(400)
  }
  expect((await post(owner, { action: 'issue', amount: 1 })).status).toBe(400)
  vi.useFakeTimers()
  vi.setSystemTime(Date.now() + lifetime * 1000 + 100)
  expect((await post(owner, prices)).status).toBe(401)
})

it('сохраняет лишь одно из двух изменений и отклоняет устаревший ответ', async () => {
  const first = await read('manager')
  const attempts = await Promise.all([post(first, prices), post(first, { action: 'ask' })])
  expect(attempts.map((r) => r.status).sort()).toEqual([200, 409])
  const reset = await change(await read('manager'), { action: 'reset' })
  const asked = await change(reset, { action: 'ask' })
  const before = await read('buyer')
  await change(asked, { action: 'cancel' })
  expect((await post(before, { action: 'answer', material: 'pvc' })).status).toBe(409)
  expect((await read('buyer')).view.phase).toBe('selection')
})

it('разбирает рубли в копейках без округления некорректных значений', () => {
  expect(priceInKopecks('0,01')).toBe(1)
  expect(priceInKopecks('1750.5')).toBe(175050)
  expect(priceInKopecks('99999,99')).toBe(9999999)
  for (const invalid of ['', '0', '-5', '30,777', '100000', '1e2', '+2'])
    expect(priceInKopecks(invalid)).toBeNull()
})
