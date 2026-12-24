import Papa from 'papaparse'
import type { Item } from '../src/domain/schema.ts'

export function verifyCsv(csv: string, rows: readonly Item[]) {
  const columns = [
    'id',
    'clientName',
    'supplierName',
    'supplierSku',
    'quantity',
    'unit',
    'unitPriceKopecks',
    'lineTotalKopecks',
    'shippingEta',
    'status',
  ] as const satisfies readonly (keyof Item)[]
  const { data, errors, meta } = Papa.parse<Record<string, string>>(csv, {
    header: true,
    skipEmptyLines: true,
  })
  if (errors.length || meta.fields?.join() !== columns.join())
    throw new Error('Не удалось прочитать таблицу позиций')
  if (rows.length !== data.length) throw new Error('Разное число строк в JSON и CSV')
  rows.forEach((row, index) => {
    for (const key of columns) {
      if (String(row[key] ?? '') !== data[index]?.[key])
        throw new Error(`JSON и CSV расходятся в позиции № ${row.id}, поле ${key}`)
    }
  })
}
