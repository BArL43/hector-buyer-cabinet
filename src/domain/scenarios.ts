import { z } from 'zod/mini'
import { itemSchema, isOffer, type Item } from './schema.ts'

export const orderPath = '/api/orders/853933'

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

export const scenarioName = z.enum([
  'original',
  'received',
  'selection',
  'question',
  'paid',
  'ready',
])
export const answerChoice = z.enum(['pvc', 'other'])
export type Answer = z.infer<typeof answerChoice>
export const attemptId = z.string().check(z.regex(/^[0-9a-f]{32}$/))

export const payerSchema = z.object({
  name: z.string(),
  inn: z.string(),
  kpp: z.string(),
  address: z.string(),
  email: z.string(),
})
export const invoiceSchema = z.object({
  number: z.string(),
  amount: z.int().check(z.positive()),
  payment: z.enum(['unpaid', 'paid']),
  lineIds: z.array(z.int()),
  file: z.nullable(
    z.object({
      filename: z.union([
        z.literal('invoice-demo.pdf'),
        z.string().check(z.regex(/^invoice-853933-\d+\.pdf$/)),
      ]),
      sha256: z.string().check(z.regex(/^[0-9a-f]{64}$/)),
    }),
  ),
})
export type Bill = z.infer<typeof invoiceSchema>
export type InvoiceFile = NonNullable<Bill['file']> & { url: string }
export function documentUrl(number: string, filename: string) {
  const root = number === 'DEMO-853933' ? orderPath : '/api/workspace'
  return `${root}/invoices/${encodeURIComponent(number)}/${encodeURIComponent(filename)}`
}

export const viewSchema = z.object({
  number: z.literal('853933'),
  payer: payerSchema,
  items: z.array(itemSchema).check(z.minLength(1)),
  mode: z.union([scenarioName, z.literal('workspace')]),
  phase: z.enum(['received', 'selection', 'question', 'ready']),
  questionId: z.nullable(z.int()),
  attempt: z.nullable(attemptId),
  answer: z.nullable(answerChoice),
  totals: z.object({
    total: z.int(),
    matched: z.int(),
    pending: z.int(),
    amount: z.nullable(z.int()),
  }),
  bill: z.nullable(invoiceSchema),
})
export type RequestView = z.infer<typeof viewSchema>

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
