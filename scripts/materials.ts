import raw from '../data/order.json' with { type: 'json' }
import { isOffer, orderSchema } from '../src/domain/schema.ts'

export const order = orderSchema.parse(raw)

// Состав учебного PDF зафиксирован. Изменения в примерах не затрагивают его.
const lines = order.items.filter(isOffer)
export const originalBill = {
  ...order.invoice,
  lineIds: lines.map((row) => row.id),
  amount: order.totalKopecks,
  payment: order.paymentStatus,
  sha256: '2ef1a0789df8505bd1e3615409a79b0af3f1978f07ba7931021730a383d8c7fd',
} as const
