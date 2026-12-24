import { createHash } from 'node:crypto'
import { z } from 'zod/mini'
import { money } from '../src/domain/format.ts'
import { isOffer, summarize } from '../src/domain/schema.ts'
import {
  eventSchema,
  materialName,
  materials,
  offerSchema,
  options,
  terms,
  type Command,
  type Role,
  type Workspace,
} from '../src/domain/workspace.ts'
import type { RequestView } from '../src/domain/scenarios.ts'
import type { OrderRecord } from './catalog.ts'
import { phaseOf } from './proposal.ts'

export const recordSchema = z.strictObject({
  revision: z.int().check(z.nonnegative()),
  waiting: z.boolean(),
  preference: z.nullable(materials),
  offer: z.nullable(offerSchema),
  history: z.array(eventSchema),
  sequence: z.int().check(z.positive()),
  invoice: z.nullable(
    z.strictObject({
      at: z.int(),
      amount: z.int(),
      digest: z.string(),
      pdf: z.string(),
      paid: z.boolean(),
    }),
  ),
})
export type RecordState = z.infer<typeof recordSchema>
export function initial(): RecordState {
  return {
    revision: 0,
    waiting: false,
    preference: null,
    offer: null,
    history: [],
    sequence: 1,
    invoice: null,
  }
}
export function digest(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex')
}
function billNumber(sequence: number) {
  return `DEMO-853933-${sequence}`
}
export function billFile(sequence: number) {
  return `invoice-853933-${sequence}.pdf`
}

function current(order: OrderRecord, state: RecordState): RequestView {
  const { offer, invoice, preference, waiting } = state
  if (
    (offer && preference && offer.material !== preference) ||
    (waiting && (offer || preference)) ||
    (invoice && !offer)
  )
    throw new Error('Несогласованное состояние подбора')
  const items = order.items.map((item) => {
    if (item.id !== 10 || !offer) return item
    const product = options[offer.material]
    return {
      ...item,
      status: 'matched' as const,
      supplierName: product.title,
      supplierSku: product.sku,
      shippingEta: terms[offer.term],
      unitPriceKopecks: offer.price,
      lineTotalKopecks: offer.price * item.quantity,
    }
  })
  const totals = summarize(items)
  if (invoice && (invoice.amount !== totals.amount || totals.pending))
    throw new Error('Состав счёта изменился')
  return {
    number: order.number,
    payer: order.payer,
    mode: 'workspace',
    items,
    totals,
    phase: phaseOf(items, true, waiting ? 10 : undefined),
    questionId: waiting ? 10 : null,
    attempt: null,
    answer: null,
    bill: invoice
      ? {
          number: billNumber(state.sequence),
          lineIds: items.map((line) => line.id),
          amount: invoice.amount,
          payment: invoice.paid ? 'paid' : 'unpaid',
          file: { filename: billFile(state.sequence), sha256: invoice.digest },
        }
      : order.invoice,
  }
}

export function workspace(
  order: OrderRecord,
  state: RecordState,
  role: Role,
  ticket: string,
): Workspace {
  return {
    role,
    ticket,
    revision: state.revision,
    view: current(order, state),
    preference: state.preference,
    offer: state.offer,
    history: role === 'manager' ? state.history : [],
    issuedAt: state.invoice?.at ?? null,
    originalAmount: order.invoice.amount,
    nextNumber: billNumber(state.sequence + 1),
  }
}

// Разрешённые переходы определяет сервер. null — действие больше недоступно.
export async function applyCommand(
  order: OrderRecord,
  state: RecordState,
  cmd: Command,
  at: number,
): Promise<RecordState | null> {
  const { waiting, preference, offer, invoice } = state
  function change(patch: Partial<RecordState>, text: string): RecordState {
    return {
      ...state,
      ...patch,
      revision: state.revision + 1,
      history: [{ at, text }, ...state.history].slice(0, 20),
    }
  }
  switch (cmd.action) {
    case 'reset':
      return { ...initial(), revision: state.revision + 1, sequence: state.sequence }
    case 'ask':
      if (waiting || preference || offer) return null
      return change({ waiting: true }, 'Запросили материал тройника')
    case 'cancel':
      return waiting ? change({ waiting: false }, 'Отменили запрос материала') : null
    case 'answer':
      if (!waiting) return null
      return change(
        { waiting: false, preference: cmd.material },
        `Покупатель выбрал ${materialName(cmd.material)}`,
      )
    case 'publish': {
      if (invoice || waiting || (preference && preference !== cmd.offer.material)) return null
      const updated = current(order, { ...state, offer: cmd.offer })
      if (!updated.totals.amount || updated.phase !== 'ready') return null
      return change(
        { offer: cmd.offer },
        `${offer ? 'Изменили' : 'Опубликовали'} предложение на ${money(updated.totals.amount)}`,
      )
    }
    case 'issue': {
      if (!offer || invoice || waiting) return null
      const view = current(order, state)
      const amount = view.totals.amount
      if (!amount || !view.items.every(isOffer)) return null
      const sequence = state.sequence + 1
      const number = billNumber(sequence)
      // Храним те же байты, которые выдали в момент выставления счёта.
      const { renderInvoice } = await import('./invoice.ts')
      const bytes = await renderInvoice({
        number,
        amount,
        at,
        items: view.items,
        payer: order.payer,
      })
      return change(
        {
          sequence,
          invoice: {
            at,
            amount,
            paid: false,
            digest: digest(bytes),
            pdf: bytes.toString('base64'),
          },
        },
        `Выставили счёт ${number} на ${money(amount)}`,
      )
    }
    case 'pay':
      if (!invoice || invoice.paid) return null
      return change({ invoice: { ...invoice, paid: true } }, 'Отметили оплату учебного счёта')
  }
}
