import { order, originalBill } from './order'
import { isOffer, summarize, type Item } from './schema'

export const examples = {
  original: ['Исходная заявка', '9 из 10 · Счёт на 9 позиций'],
  received: ['Заявка получена', 'Подбор ещё не начат'],
  selection: ['Начали подбор', 'Подобраны 3 позиции'],
  question: ['Нужно уточнение', 'Вопрос по тройнику'],
  paid: ['Счёт оплачен', 'Подбор тройника продолжается'],
  ready: ['Предложение готово', '10 из 10 · Тройник вне счёта'],
} as const

export type Scenario = keyof typeof examples
export type Filter = 'all' | 'matched' | 'pending'
export type Phase = 'received' | 'selection' | 'question' | 'ready'

type Bill = {
  amount: number
  lineIds: readonly number[]
  number: string
  payment: 'paid' | 'unpaid'
  file: typeof originalBill | null
}

export function phaseOf(items: readonly Item[], started: boolean, questionId?: number): Phase {
  if (questionId !== undefined) {
    if (!started || !items.some((item) => item.id === questionId && !isOffer(item)))
      throw new Error('Вопрос возможен только в ходе подбора по строке без предложения')
    return 'question'
  }
  if (!started) {
    if (items.some(isOffer)) throw new Error('До начала подбора в заявке не может быть предложений')
    return 'received'
  }
  return items.every(isOffer) ? 'ready' : 'selection'
}

function pending({ id, clientName, quantity, unit }: Item): Item {
  return {
    id,
    clientName,
    quantity,
    unit,
    status: 'pending',
    supplierSku: null,
    supplierName: null,
    unitPriceKopecks: null,
    lineTotalKopecks: null,
    shippingEta: null,
  }
}

// Условное предложение существует только в примере готовой заявки.
function simulateLastOffer(item: Item): Item {
  const unitPriceKopecks = 150_000
  return {
    ...item,
    status: 'matched',
    supplierName: 'Тройник ПВХ DN160/110, 45°',
    supplierSku: null,
    unitPriceKopecks,
    lineTotalKopecks: item.quantity * unitPriceKopecks,
    shippingEta: null,
  }
}

function rowsFor(mode: Scenario) {
  switch (mode) {
    case 'received':
      return order.items.map(pending)
    case 'question':
    case 'selection':
      return order.items.map((row, i) => (i < 3 ? row : pending(row)))
    case 'ready':
      return order.items.map((row) => (row.id === 10 ? simulateLastOffer(row) : row))
    default:
      return order.items
  }
}

function billFor(mode: Scenario): Bill | null {
  if (mode !== 'original' && mode !== 'paid' && mode !== 'ready') return null
  return {
    number: originalBill.number,
    lineIds: originalBill.lineIds,
    amount: originalBill.amount,
    payment: mode === 'paid' ? 'paid' : originalBill.payment,
    // PDF описывает неоплаченный счёт и незавершённый подбор.
    file: mode === 'original' ? originalBill : null,
  }
}

export function scenario(mode: Scenario) {
  const items = rowsFor(mode)
  const questionId = mode === 'question' ? 10 : undefined
  return {
    mode,
    items,
    questionId,
    phase: phaseOf(items, mode !== 'received', questionId),
    totals: summarize(items),
    bill: billFor(mode),
  }
}

export type RequestView = ReturnType<typeof scenario>

export function selectItems(items: readonly Item[], filter: Filter, query: string) {
  const term = query.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е')
  return items.filter((row) => {
    if (filter !== 'all' && row.status !== filter) return false
    if (!term) return true
    return [row.clientName, row.supplierName, row.supplierSku].some((field) =>
      field?.toLocaleLowerCase('ru').replaceAll('ё', 'е').includes(term),
    )
  })
}

export function byShipment(items: readonly Item[]) {
  const groups = new Map<string, Item[]>()
  for (const row of items) {
    const key = isOffer(row) ? (row.shippingEta ?? 'unknown') : 'pending'
    const list = groups.get(key)
    if (list) list.push(row)
    else groups.set(key, [row])
  }
  return Array.from(groups, ([eta, lines]) => ({ eta, lines }))
}
