import PDFDocument from 'pdfkit'
import { join } from 'node:path'
import type { Offer } from '../src/domain/schema.ts'
import type { RequestView } from '../src/domain/scenarios.ts'
import { invoiceDate } from '../src/domain/workspace.ts'
import { money } from '../src/domain/format.ts'

type Invoice = {
  number: string
  at: number
  items: Offer[]
  payer: RequestView['payer']
  amount: number
}

export async function renderInvoice({ number, at, items, payer, amount }: Invoice) {
  const font = (weight: string) => join(process.cwd(), '.runtime', weight + '.ttf')
  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    font: font('regular'),
    info: {
      Title: `Учебный счёт ${number}`,
      Author: 'Гектор · Учебный пример',
      CreationDate: new Date(at),
    },
  })
  doc.registerFont('body', font('regular')).registerFont('bold', font('bold'))
  const buffers: Buffer[] = []
  doc.on('data', (chunk: Buffer) => buffers.push(chunk))
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(buffers)))
    doc.on('error', reject)
  })
  function text(
    value: string,
    x: number,
    y: number,
    width: number,
    size = 10,
    bold = false,
    align: 'left' | 'right' = 'left',
  ) {
    doc
      .font(bold ? 'bold' : 'body')
      .fontSize(size)
      .fillColor('black')
      .text(value, x, y, { width, align, lineGap: 0.6 })
  }
  function rule(y: number) {
    doc.moveTo(38, y).lineTo(557, y).lineWidth(0.55).strokeColor('#d0d6de').stroke()
  }
  text('Гектор', 38, 34, 155, 19, true)
  text('УЧЕБНЫЙ ДОКУМЕНТ   /   НЕ ОПЛАЧИВАТЬ', 190, 41, 367, 10, true, 'right')
  rule(70)
  text(`Счёт № ${number}`, 38, 88, 518, 23, true)
  text(`от ${invoiceDate(at)}    ·    Заявка № 853933    ·    Взамен DEMO-853933`, 39, 123, 519, 11)
  text('Плательщик', 38, 159, 93, 10, true)
  text(payer.name, 139, 159, 415, 11, true)
  text(`ИНН ${payer.inn}    КПП ${payer.kpp}    ·    ${payer.address}`, 139, 178, 418)
  doc.roundedRect(38, 207, 519, 29, 6).fill('#edf3f9')
  const columns = (row: string[], y: number, header = false) => {
    const cells = [
      [46, 20],
      [70, 237],
      [312, 49],
      [367, 81],
      [451, 97],
    ] as const
    cells.forEach(([x, w], i) =>
      text(row[i]!, x, y, w, header ? 9.5 : 10, header || i === 4, i > 1 ? 'right' : 'left'),
    )
  }
  columns(['№', 'Товар поставщика', 'Кол-во', 'Цена', 'Сумма'], 215, true)
  items.forEach((row, i) => {
    const top = 239 + i * 41
    columns(
      [
        String(row.id),
        row.supplierName.replace(/, (\d+°)$/, ',\u00a0$1'),
        `${row.quantity} ${row.unit}`,
        money(row.unitPriceKopecks),
        money(row.lineTotalKopecks),
      ],
      top + 8,
    )
    rule(top + 41)
  })
  text(`Всего позиций: ${items.length}`, 38, 672, 180, 11)
  text('Итого', 230, 671, 114, 12, true, 'right')
  text(money(amount), 350, 663, 207, 21, true, 'right')
  doc.roundedRect(38, 713, 519, 63, 9).fill('#edf3f9')
  text('Это учебный счёт. Оплачивать его нельзя.', 52, 724, 483, 11, true)
  text('Этот документ заменяет прежний счёт и включает все десять позиций.', 52, 744, 486, 10)
  text('Гектор   /   Кабинет покупателя', 38, 796, 358, 9)
  text('1 из 1', 440, 796, 117, 9, false, 'right')
  doc.end()
  return done
}
