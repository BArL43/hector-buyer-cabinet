import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, renameSync } from 'node:fs'
import { order, originalBill } from './materials.ts'
import { isOffer } from '../src/domain/schema.ts'
import { DEMO_BUYER, readOrder } from '../server/catalog.ts'
import assert from 'node:assert/strict'

mkdirSync('.runtime', { recursive: true })
for (const [variant, name] of [
  ['400Regular', 'regular'],
  ['700Bold', 'bold'],
]) {
  copyFileSync(
    `node_modules/@expo-google-fonts/roboto/${variant}/Roboto_${variant}.ttf`,
    `.runtime/${name}.ttf`,
  )
}
const temp = `.runtime/catalog-${process.pid}.sqlite`
const db = new DatabaseSync(temp)
try {
  db.exec(readFileSync('server/schema.sql', 'utf8'))
  db.exec('BEGIN')
  const { payer, number, invoice } = order
  db.prepare('INSERT INTO buyers VALUES (?, ?, ?, ?, ?, ?)').run(
    DEMO_BUYER,
    payer.name,
    payer.inn,
    payer.kpp,
    payer.address,
    payer.email,
  )
  db.prepare('INSERT INTO orders VALUES (?, ?, ?)').run(number, DEMO_BUYER, order.currency)
  db.prepare('INSERT INTO invoices VALUES (?, ?, ?, ?)').run(
    invoice.number,
    number,
    order.paymentStatus,
    originalBill.amount,
  )
  const line = db.prepare('INSERT INTO lines VALUES (?, ?, ?, ?, ?)')
  const offer = db.prepare('INSERT INTO offers VALUES (?, ?, ?, ?, ?, ?)')
  const fixed = db.prepare('INSERT INTO invoice_lines VALUES (?, ?, ?, ?, ?, ?, ?)')
  for (const item of order.items) {
    line.run(number, item.id, item.clientName, item.quantity, item.unit)
    if (!isOffer(item)) continue
    offer.run(
      number,
      item.id,
      item.supplierName,
      item.supplierSku,
      item.unitPriceKopecks,
      item.shippingEta,
    )
    fixed.run(
      invoice.number,
      number,
      item.id,
      item.supplierName,
      item.quantity,
      item.unit,
      item.unitPriceKopecks,
    )
  }
  for (const filename of [invoice.filename, 'invoice-preview.png']) {
    const bytes = readFileSync('data/materials/' + filename)
    db.prepare('INSERT INTO documents VALUES (?, ?, ?, ?)').run(
      invoice.number,
      filename,
      createHash('sha256').update(bytes).digest('hex'),
      bytes,
    )
  }
  const snapshot = readOrder(db, DEMO_BUYER, number)
  assert.deepEqual(snapshot?.items, order.items)
  assert.deepEqual(snapshot?.invoice.lineIds, originalBill.lineIds)
  assert.equal(snapshot?.invoice.file?.sha256, originalBill.sha256)
  assert.equal(snapshot?.invoice.amount, originalBill.amount)
  db.exec('COMMIT')
} finally {
  db.close()
}
renameSync(temp, '.runtime/catalog.sqlite')
console.log('Каталог SQLite собран. Все позиции и состав счёта сверены с источником.')
