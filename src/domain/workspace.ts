import { z } from 'zod/mini'
import { viewSchema } from './scenarios.ts'

export const roles = z.enum(['manager', 'buyer'])
export type Role = z.infer<typeof roles>
export const materials = z.enum(['pvc', 'pp'])
export type Material = z.infer<typeof materials>

// Условные варианты для строки № 10. У исходной заявки по-прежнему нет цены.
export const options = {
  pvc: {
    short: 'ПВХ',
    title: 'Тройник ПВХ DN160/110, 45°',
    sku: 'DEMO-010-A',
    price: 150_000,
    term: 'fast',
  },
  pp: {
    short: 'Полипропилен',
    title: 'Тройник ПП DN160/110, 45°',
    sku: 'DEMO-010-B',
    price: 175_000,
    term: 'standard',
  },
} as const
export function materialName(value: Material) {
  return value === 'pp' ? 'полипропилен' : 'ПВХ'
}
export const terms = {
  fast: '2-3 рабочих дня после оплаты',
  standard: '5-7 рабочих дней после оплаты',
  later: '10-12 рабочих дней после оплаты',
  unknown: null,
} as const

export const offerSchema = z.strictObject({
  material: materials,
  price: z.int().check(z.gte(1), z.lte(9_999_999)),
  term: z.enum(['fast', 'standard', 'later', 'unknown']),
})
export type OfferInput = z.infer<typeof offerSchema>
export const commandSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('ask') }),
  z.strictObject({ action: z.literal('cancel') }),
  z.strictObject({ action: z.literal('answer'), material: materials }),
  z.strictObject({ action: z.literal('publish'), offer: offerSchema }),
  z.strictObject({ action: z.literal('issue') }),
  z.strictObject({ action: z.literal('pay') }),
  z.strictObject({ action: z.literal('reset') }),
])
export type Command = z.infer<typeof commandSchema>
export const eventSchema = z.object({ at: z.int(), text: z.string() })
export const workspaceSchema = z.object({
  role: roles,
  ticket: z.string().check(z.regex(/^[a-f0-9]{64}$/)),
  revision: z.int().check(z.nonnegative()),
  view: viewSchema,
  preference: z.nullable(materials),
  offer: z.nullable(offerSchema),
  history: z.array(eventSchema),
  issuedAt: z.nullable(z.int()),
  originalAmount: z.int(),
  nextNumber: z.string(),
})
export type Workspace = z.infer<typeof workspaceSchema>

export function priceInKopecks(value: string) {
  const parts = /^(\d{1,5})(?:[.,](\d{1,2}))?$/.exec(value.trim())
  if (!parts) return null
  const amount = Number(parts[1]) * 100 + Number((parts[2] ?? '').padEnd(2, '0'))
  return amount || null
}

const date = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})
export const invoiceDate = (ms: number) => date.format(ms)
