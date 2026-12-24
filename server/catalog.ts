import { createHash } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod/mini'
import { invoiceSchema, payerSchema } from '../src/domain/scenarios.ts'
import { itemSchema } from '../src/domain/schema.ts'

// Только вымышленная организация. В личном кабинете её определял бы провайдер входа.
export const DEMO_BUYER = 1

export function readOrder(db: DatabaseSync, buyer: number, number: string) {
  const person = db
    .prepare(
      `SELECT b.name, b.inn, b.kpp, b.address, b.email
   FROM orders o JOIN buyers b ON b.id=o.buyer_id
   WHERE o.number=? AND b.id=?`,
    )
    .get(number, buyer)
  if (!person) return null

  const items = db
    .prepare(
      `SELECT l.line_no AS id, l.requested AS clientName, l.quantity, l.unit,
   CASE WHEN f.line_no IS NULL THEN 'pending' ELSE 'matched' END AS status,
   f.title AS supplierName, f.sku AS supplierSku, f.price AS unitPriceKopecks,
   f.price*l.quantity AS lineTotalKopecks, f.eta AS shippingEta
   FROM lines l LEFT JOIN offers f USING(order_no,line_no)
   WHERE l.order_no=? ORDER BY l.line_no`,
    )
    .all(number)

  const bill = db
    .prepare(
      `SELECT i.number,i.amount,i.payment,d.filename,d.digest AS sha256
   FROM invoices i JOIN documents d ON i.number=d.invoice_no
   WHERE i.order_no=? AND d.filename='invoice-demo.pdf'`,
    )
    .get(number)
  if (!bill) throw new Error('Нет снимка учебного счёта')
  const fixed = db
    .prepare(
      `SELECT line_no AS id, quantity*price AS amount FROM invoice_lines
   WHERE order_no=? AND invoice_no=? ORDER BY line_no`,
    )
    .all(number, bill.number!)
  if (!fixed.length || fixed.reduce((sum, row) => sum + Number(row.amount), 0) !== bill.amount)
    throw new Error('Сумма счёта расходится с его составом')
  return {
    number: z.literal('853933').parse(number),
    payer: payerSchema.parse(person),
    items: z.array(itemSchema).check(z.minLength(1)).parse(items),
    invoice: invoiceSchema.parse({ ...bill, lineIds: fixed.map((row) => row.id), file: bill }),
  }
}
export type OrderRecord = NonNullable<ReturnType<typeof readOrder>>

export function readDocument(
  db: DatabaseSync,
  buyer: number,
  number: string,
  invoice: string,
  filename: string,
) {
  if (filename !== 'invoice-demo.pdf' && filename !== 'invoice-preview.png') return null
  const record = db
    .prepare(
      `SELECT d.bytes,d.digest FROM documents d
    JOIN invoices i ON i.number=d.invoice_no
    JOIN orders o ON o.number=i.order_no
    WHERE o.buyer_id=? AND o.number=? AND i.number=? AND d.filename=?`,
    )
    .get(buyer, number, invoice, filename)
  if (!record) return null
  if (
    !(record.bytes instanceof Uint8Array) ||
    createHash('sha256').update(record.bytes).digest('hex') !== record.digest
  )
    throw new Error('Нарушена целостность учебного документа')
  return new Uint8Array(record.bytes)
}
