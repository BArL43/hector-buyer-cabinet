import { isOffer, summarize, type Item } from '../src/domain/schema.ts'
import {
  type Bill,
  type Phase,
  type RequestView,
  type Scenario,
  type Answer,
} from '../src/domain/scenarios.ts'
import type { OrderRecord } from './catalog.ts'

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

function rowsFor(order: OrderRecord, mode: Scenario) {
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

function billFor(invoice: Bill, mode: Scenario): Bill | null {
  if (mode !== 'original' && mode !== 'paid' && mode !== 'ready') return null
  return {
    ...invoice,
    payment: mode === 'paid' ? 'paid' : invoice.payment,
    // PDF описывает неоплаченный счёт и незавершённый подбор.
    file: mode === 'original' ? invoice.file : null,
  }
}

export function scenario(
  order: OrderRecord,
  mode: Scenario,
  session?: { attempt: string; answer: Answer | null },
): RequestView {
  if ((mode === 'question') !== Boolean(session))
    throw new Error('Сессия нужна только для уточнения')
  const items = rowsFor(order, mode)
  const answer = session?.answer ?? null
  const questionId = mode === 'question' && !answer ? 10 : null
  return {
    number: order.number,
    payer: order.payer,
    mode,
    items,
    questionId,
    answer,
    attempt: session?.attempt ?? null,
    phase: phaseOf(items, mode !== 'received', questionId ?? undefined),
    totals: summarize(items),
    bill: billFor(order.invoice, mode),
  }
}
