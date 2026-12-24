import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { order, originalBill } from '../src/domain/order.ts'
import { money } from '../src/domain/format.ts'
import { verifyCsv } from './csv.ts'

const source = (file: string) => readFile(new URL('../' + file, import.meta.url))
const [csv, pdf, json, preview] = await Promise.all([
  source('data/positions.csv'),
  source('public' + originalBill.url),
  source('data/order.json'),
  source('public/materials/invoice-preview.png'),
])
verifyCsv(csv.toString('utf8'), order.items)

// Не даём случайно разойтись заявке, счёту и его изображению.
const files = [
  ['PDF', pdf, originalBill.sha256],
  ['JSON', json, '27a308b4da25dedc0afa65cfea34a045e366370de5eaec74de57817d4b38862a'],
  ['CSV', csv, '678e08e68bf49e31f459246e72a8bb7e50827c7d996dffcf0edbd14e112fee85'],
  ['Предпросмотр', preview, '805afcdcb6ee1e51d94b7fccf02973330a55211f333a8304e7920758eabd03fc'],
] as const
for (const [title, bytes, expected] of files) {
  if (createHash('sha256').update(bytes).digest('hex') !== expected)
    throw new Error(`${title} изменён. Сверьте комплект учебных материалов.`)
}
console.log(
  `Заявка № ${order.number} · ${order.processedCount} из ${order.totalCount} · ${money(order.totalKopecks)}. JSON, CSV, PDF и предпросмотр проверены.`,
)
