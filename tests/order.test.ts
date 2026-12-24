import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { orderSchema, summarize } from '../src/domain/schema'
import { order } from '../scripts/materials'
import { verifyCsv } from '../scripts/csv'
import { money, positions, productName, eta } from '../src/domain/format'
import { byShipment, selectItems, type Scenario } from '../src/domain/scenarios'
import { scenario as renderOrder, phaseOf } from '../server/proposal'
import { DatabaseSync } from 'node:sqlite'
import { readOrder, DEMO_BUYER } from '../server/catalog'
const db = new DatabaseSync('.runtime/catalog.sqlite', { readOnly: true })
const stored = readOrder(db, DEMO_BUYER, order.number)!
db.close()
const scenario = (mode: Scenario) =>
  renderOrder(
    stored,
    mode,
    mode === 'question' ? { attempt: '1'.repeat(32), answer: null } : undefined,
  )

const csv = readFileSync(new URL('../data/positions.csv', import.meta.url), 'utf8')
const original = scenario('original')

describe('Учебные материалы', () => {
  it('совпадают во всех полях, включая пустые ячейки CSV и ведущие нули', () => {
    expect(() => verifyCsv(csv, order.items)).not.toThrow()
    expect(order.payer.inn).toBe('0000000000')
    expect(order.payer.kpp).toBe('000000000')
    expect(order.items.at(-1)).toMatchObject({
      id: 10,
      quantity: 4,
      unit: 'шт.',
      supplierName: null,
      supplierSku: null,
      lineTotalKopecks: null,
      shippingEta: null,
      unitPriceKopecks: null,
    })
  })
  it('обнаруживают неправильный заголовок, пропуск строки и изменившийся артикул', () => {
    for (const bad of [
      csv.replace('clientName', 'other'),
      csv.split('\n').slice(0, 10).join('\n'),
      csv.replace('DEMO-002', 'X'),
    ]) {
      expect(() => verifyCsv(bad, order.items)).toThrow()
    }
  })
  it('пересчитывают каждую строку в копейках', () => {
    expect(
      order.items.map((r) =>
        r.unitPriceKopecks === null ? null : r.unitPriceKopecks * r.quantity,
      ),
    ).toEqual([1630400, 2896000, 492000, 455000, 588000, 371000, 152000, 4870000, 1724200, null])
    expect(summarize(order.items).amount).toBe(13178600)
  })
  it.each([
    { processedCount: 1 },
    { totalCount: 9 },
    { totalKopecks: 0 },
    { currency: 'USD' },
    { paymentStatus: 'paid' },
  ])('отклоняет противоречивые данные %j', (change) => {
    expect(orderSchema.safeParse({ ...order, ...change }).success).toBe(false)
  })
  it.each([
    { id: 2 },
    { unitPriceKopecks: null },
    { quantity: 2.5 },
    { quantity: 0 },
    { lineTotalKopecks: 1 },
    { supplierName: '' },
  ])('не пропускает испорченную строку %j', (change) => {
    const items = order.items.map((row) => (row.id === 1 ? { ...row, ...change } : row))
    expect(orderSchema.safeParse({ ...order, items }).success).toBe(false)
  })
  it('нельзя подставить ноль вместо неизвестной цены', () => {
    const items = order.items.map((row) => (row.id === 10 ? { ...row, unitPriceKopecks: 0 } : row))
    expect(orderSchema.safeParse({ ...order, items }).success).toBe(false)
  })
})

describe('Сценарии', () => {
  const cases: [Scenario, string, number, number | null, string | null][] = [
    ['original', 'selection', 9, 13178600, 'unpaid'],
    ['received', 'received', 0, null, null],
    ['selection', 'selection', 3, 5018400, null],
    ['question', 'question', 3, 5018400, null],
    ['paid', 'selection', 9, 13178600, 'paid'],
    ['ready', 'ready', 10, 13778600, 'unpaid'],
  ]
  it.each(cases)(
    '%s — обработка, предложение и счёт согласованы',
    (mode, phase, matched, amount, payment) => {
      const v = scenario(mode)
      expect(v.phase).toBe(phase)
      expect(v.totals).toEqual({ matched, pending: 10 - matched, total: 10, amount })
      expect(v.bill?.payment ?? null).toBe(payment)
      expect(Boolean(v.bill?.file)).toBe(mode === 'original')
      if (v.bill) {
        expect(v.bill.lineIds).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
        expect(v.bill.amount).toBe(13178600)
      }
    },
  )
  it('отличает начало подбора без цен от получения заявки', () => {
    const rows = scenario('received').items
    expect(phaseOf(rows, true)).toBe('selection')
    expect(phaseOf(rows, false)).toBe('received')
  })
  it('не задаёт вопрос о подобранной или несуществующей строке', () => {
    expect(() => phaseOf(order.items, true, 1)).toThrow()
    expect(() => phaseOf(order.items, true, 11)).toThrow()
    expect(() => phaseOf(order.items, false, 10)).toThrow()
    expect(() => phaseOf(order.items, false)).toThrow()
  })
  it('ответ продолжает подбор с теми же предложениями', () => {
    expect(scenario('question').items).toEqual(scenario('selection').items)
  })
  it('пример нового предложения не изменяет исходную позицию', () => {
    expect(scenario('ready').items.at(-1)).toMatchObject({
      status: 'matched',
      lineTotalKopecks: 600000,
      shippingEta: null,
    })
    expect(order.items.at(-1)?.status).toBe('pending')
  })
  it('фильтрует, не меняя стоимость всей заявки', () => {
    const pending = selectItems(order.items, 'pending', 'тройник')
    expect(pending.map((r) => r.id)).toEqual([10])
    expect(summarize(pending).amount).toBeNull()
    expect(original.totals.amount).toBe(13178600)
  })
  it('ищет по запросу, предложению и артикулу только среди видимых данных', () => {
    for (const term of [' ду110, 3 м ', 'SiNIKOn', 'demo-001'])
      expect(selectItems(order.items, 'all', term).map((r) => r.id)).toEqual([1])
    expect(selectItems(scenario('selection').items, 'all', 'DEMO-009')).toHaveLength(0)
    expect(selectItems(order.items, 'pending', 'DEMO-001')).toHaveLength(0)
  })
  it('группирует по сроку отгрузки, отделяет ожидание от товара без срока', () => {
    expect(byShipment(order.items).map((g) => g.lines.length)).toEqual([7, 2, 1])
    expect(byShipment(order.items).at(-1)?.eta).toBe('pending')
    expect(byShipment(scenario('ready').items).at(-1)?.eta).toBe('unknown')
  })
})

it('отображает валюту, единицы и рабочие дни без потери точности', () => {
  expect(money(13178600)).toBe('131 786 ₽')
  expect(money(19999)).toBe('199,99 ₽')
  expect(money(189950)).toBe('1 899,50 ₽')
  expect([1, 3, 11].map(positions)).toEqual(['1 позиция', '3 позиции', '11 позиций'])
  expect(productName('DN110, 45° 3000 мм')).toBe('DN110, 45° 3000 мм')
  expect(eta('2-3 рабочих дня после оплаты')).toBe('2–3 раб. дня после оплаты')
})
