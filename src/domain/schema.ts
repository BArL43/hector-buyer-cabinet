import { z } from 'zod/mini'

const text = z.string().check(z.trim(), z.minLength(1))
const positive = z.int().check(z.positive())
const requested = {
  id: positive,
  clientName: text,
  quantity: positive,
  unit: text,
}

export const itemSchema = z.discriminatedUnion('status', [
  z.object({
    ...requested,
    status: z.literal('matched'),
    supplierName: text,
    supplierSku: z.nullable(text),
    unitPriceKopecks: positive,
    lineTotalKopecks: positive,
    shippingEta: z.nullable(text),
  }),
  z.object({
    ...requested,
    status: z.literal('pending'),
    supplierName: z.null(),
    supplierSku: z.null(),
    unitPriceKopecks: z.null(),
    lineTotalKopecks: z.null(),
    shippingEta: z.null(),
  }),
])

export type Item = z.infer<typeof itemSchema>
export type Offer = Extract<Item, { status: 'matched' }>

export function isOffer(item: Item): item is Offer {
  return item.status === 'matched'
}

export function summarize(items: readonly Item[]) {
  const offers = items.filter(isOffer)
  const amount = offers.reduce((sum, row) => sum + row.unitPriceKopecks * row.quantity, 0)
  return {
    matched: offers.length,
    pending: items.length - offers.length,
    total: items.length,
    amount: offers.length ? amount : null,
  }
}

// Пустая цена допустима только для строки, которую ещё подбирают.
export const orderSchema = z
  .object({
    number: text,
    currency: z.literal('RUB'),
    paymentStatus: z.literal('unpaid'),
    totalCount: positive,
    processedCount: z.int().check(z.nonnegative()),
    totalKopecks: z.int().check(z.nonnegative()),
    payer: z.object({
      name: text,
      inn: z.string().check(z.regex(/^\d{10}$/)),
      kpp: z.string().check(z.regex(/^\d{9}$/)),
      address: text,
      email: z.email(),
      isFictional: z.literal(true),
      note: text,
    }),
    invoice: z.object({
      number: text,
      filename: z.literal('invoice-demo.pdf'),
      url: z.literal('/materials/invoice-demo.pdf'),
      isTraining: z.literal(true),
      note: text,
    }),
    items: z.array(itemSchema).check(z.minLength(1)),
  })
  .check(
    z.superRefine((order, ctx) => {
      const fail = (path: (string | number)[], message: string) =>
        ctx.addIssue({ code: 'custom', path, message })
      const ids = new Set<number>()
      order.items.forEach((row, i) => {
        if (ids.has(row.id)) fail(['items', i, 'id'], 'Номер позиции повторяется')
        ids.add(row.id)
        if (isOffer(row) && row.quantity * row.unitPriceKopecks !== row.lineTotalKopecks) {
          fail(
            ['items', i, 'lineTotalKopecks'],
            'Сумма строки не совпадает с произведением количества и цены',
          )
        }
      })
      const { total, matched, amount } = summarize(order.items)
      if (total !== order.totalCount) fail(['totalCount'], 'Неверное число строк')
      if (matched !== order.processedCount) fail(['processedCount'], 'Неверное число предложений')
      if ((amount ?? 0) !== order.totalKopecks)
        fail(['totalKopecks'], 'Итог не совпадает с суммой предложений')
    }),
  )
