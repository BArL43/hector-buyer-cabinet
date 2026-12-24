const rubles = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  minimumFractionDigits: 2,
  trailingZeroDisplay: 'stripIfInteger',
  maximumFractionDigits: 2,
})
export function money(kopecks: number) {
  return rubles.format(kopecks / 100).replaceAll(' ', '\u00a0')
}

const plural = new Intl.PluralRules('ru-RU')
export function positions(n: number) {
  const form = plural.select(n)
  return `${n}\u00a0${form === 'one' ? 'позиция' : form === 'few' ? 'позиции' : 'позиций'}`
}

export function eta(value: string) {
  return value.replace(/(\d+)-(\d+)/g, '$1–$2').replace('рабочих', 'раб.')
}

// Сохраняем число и единицу измерения на одной строке.
export function productName(name: string) {
  return name
    .replace(/(\d+) (мм|м)(?=\s|,|$)/gu, '$1\u00a0$2')
    .replace(/(DN[\d/]+,?) (\d+°)/gu, '$1\u00a0$2')
}
