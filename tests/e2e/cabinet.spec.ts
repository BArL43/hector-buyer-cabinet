import { test, expect, type Page, type Download } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import source from '../../data/order.json' with { type: 'json' }
import { AxeBuilder } from '@axe-core/playwright'

const invoice = /Счёт DEMO-853933/
const errors = new WeakMap<Page, string[]>()
const button = (page: Page, name: RegExp) => page.getByRole('button', { name })
const row = (page: Page, id: number) => page.locator(`[data-line="${id}"]`)
const bill = (page: Page) => page.getByRole('region', { name: invoice })
const modal = (page: Page) => page.getByRole('dialog')
const labels = (value: string) => value.replaceAll(/\s+/g, ' ')
async function sample(page: Page, choice: RegExp) {
  await button(page, /Демо-режим/).click()
  await modal(page).getByRole('button', { name: choice }).click()
  await expect(modal(page)).toHaveCount(0)
}
async function checkFile(file: Download) {
  expect(file.suggestedFilename()).toBe(source.invoice.filename)
  const [saved, original] = await Promise.all([
    readFile(await file.path()),
    readFile(resolve('data/materials/invoice-demo.pdf')),
  ])
  expect(saved.equals(original)).toBe(true)
}
async function audit(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual([])
}

test.beforeEach(async ({ page }) => {
  const issues: string[] = []
  errors.set(page, issues)
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
      issues.push(m.text().slice(0, 220))
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Заявка № 853933')
})
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([])
})

test('показывает исходные названия, цены, количество, отгрузку и реквизиты', async ({ page }) => {
  await expect(page.getByRole('heading', { name: /Подобрано 9 из 10/ })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Ход заявки' }).locator('[aria-current]')).toHaveText(
    'Подбираем товары',
  )
  await expect(bill(page)).toContainText('131 786 ₽')
  await expect(bill(page)).toContainText('Не оплачен')
  await expect(page.locator('[data-line]')).toHaveCount(10)
  const currency = (value: number) => (value / 100).toLocaleString('ru-RU') + ' ₽'
  for (const item of source.items) {
    const entry = row(page, item.id)
    await expect(entry).toContainText(labels(item.clientName))
    await expect(entry).toContainText(`${item.quantity} ${item.unit}`)
    if (
      item.status === 'matched' &&
      item.supplierName &&
      item.shippingEta &&
      item.unitPriceKopecks &&
      item.lineTotalKopecks
    ) {
      await expect(entry).toContainText(labels(item.supplierName))
      await expect(entry).toContainText(currency(item.unitPriceKopecks))
      await expect(entry).toContainText(currency(item.lineTotalKopecks))
      await expect(entry.locator('..').getByRole('heading')).toContainText(
        item.shippingEta.replace('-', '–').replace('рабочих', 'раб.'),
      )
    } else {
      await expect(entry).not.toContainText('₽')
      await expect(entry).toContainText('Цена уточняется')
      await expect(entry).toContainText('Вне итога')
    }
  }
  await button(page, /Реквизиты плательщика\. ООО/).click()
  for (const value of [
    source.payer.name,
    source.payer.inn,
    source.payer.kpp,
    source.payer.address,
    source.payer.email,
  ])
    await expect(modal(page)).toContainText(value)
  await page.keyboard.press('Escape')
  await expect(button(page, /Реквизиты плательщика\. ООО/)).toBeFocused()
})

test('фильтры, поиск и окно товара работают с клавиатуры', async ({ page, browserName }) => {
  await button(page, /^тройник DN160/).click()
  await expect(page.locator('[data-line]')).toHaveCount(1)
  await expect(row(page, 10)).toBeVisible()
  await expect(bill(page)).toContainText('131 786 ₽')
  await button(page, /Подобраны 9/).click()
  await expect(page.locator('[data-line]')).toHaveCount(9)
  await button(page, /Все 10/).click()
  await page.keyboard.press('/')
  const input = page.getByRole('searchbox')
  await expect(input).toBeFocused()
  for (const [match, id] of [
    ['DEMO-009', 9],
    ['Ду110, 3 м', 1],
    ['sinikon', 1],
  ] as const) {
    await input.fill(match)
    await expect(page.locator('[data-line]')).toHaveCount(1)
    await expect(row(page, id)).toBeVisible()
  }
  await input.fill('пустой запрос')
  await expect(page.getByText('Ничего не нашли')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, /Поиск товара/)).toBeFocused()
  // Системный переход по всем кнопкам в WebKit на macOS — Option + Tab.
  const useOption = browserName === 'webkit' && process.platform === 'darwin'
  await page.keyboard.press(useOption ? 'Alt+Tab' : 'Tab')
  await expect(row(page, 1)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(modal(page)).toContainText('DEMO-001')
  await expect(modal(page)).toContainText('2–3 рабочих дня после оплаты')
  await page.keyboard.press('Escape')
  await expect(row(page, 1)).toBeFocused()
})

test('предпросмотр, масштабирование и повторное скачивание исходного PDF', async ({ page }) => {
  await button(page, /Просмотреть счёт/).click()
  const preview = modal(page).getByRole('region', { name: 'Предпросмотр счёта' })
  await expect(preview.locator('img')).toHaveJSProperty('naturalHeight', 1480)
  await button(page, /Увеличить счёт/).click()
  expect(await preview.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true)
  await button(page, /Уменьшить счёт/).click()
  const [one] = await Promise.all([
    page.waitForEvent('download'),
    modal(page)
      .getByRole('button', { name: /Скачать счёт/ })
      .click(),
  ])
  await checkFile(one)
  await page.keyboard.press('Escape')
  const [two] = await Promise.all([
    page.waitForEvent('download'),
    bill(page)
      .getByRole('button', { name: /Скачать счёт/ })
      .click(),
  ])
  await checkFile(two)
  await expect(bill(page)).toContainText('Не оплачен')
})

test('скачивание работает даже при недоступном предпросмотре', async ({ page }) => {
  await page.route('**/invoice-preview.png', (route) =>
    route.fulfill({ contentType: 'image/png', body: 'no image' }),
  )
  await button(page, /Просмотреть счёт/).click()
  await expect(modal(page).getByRole('alert')).toContainText('Можно скачать PDF')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    modal(page)
      .getByRole('button', { name: /Скачать счёт/ })
      .click(),
  ])
  await checkFile(file)
})

test('помогает скопировать номер при запрете доступа к буферу обмена', async ({ page }) => {
  // Приложение не должно менять системный буфер во время проверки.
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await button(page, /Скопировать номер заявки/).click()
  const field = modal(page).getByRole('textbox', { name: 'Скопируйте номер вручную' })
  await expect(field).toHaveValue(source.number)
  await expect(field).toBeFocused()
  await expect(field).toHaveJSProperty('selectionEnd', source.number.length)
  await page.keyboard.press('Escape')
  await expect(modal(page)).toHaveCount(0)
})

test('отклоняет HTML и повреждённый PDF, допускает повтор', async ({ page }) => {
  let attempt = 0
  const downloads: Download[] = []
  page.on('download', (f) => downloads.push(f))
  await page.route('**/invoice-demo.pdf', (route) => {
    attempt++
    if (attempt === 1)
      return route.fulfill({ contentType: 'text/html', body: '<html>error</html>' })
    if (attempt === 2)
      return route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.7 broken' })
    return route.continue()
  })
  await button(page, /Скачать счёт/).click()
  await expect(bill(page)).toContainText('Не удалось скачать')
  await button(page, /Повторить/).click()
  await expect.poll(() => attempt).toBe(2)
  await expect(button(page, /Повторить/)).toBeVisible()
  expect(downloads).toHaveLength(0)
  const [retry] = await Promise.all([
    page.waitForEvent('download'),
    button(page, /Повторить/).click(),
  ])
  await checkFile(retry)
  await expect(bill(page)).not.toContainText('Не удалось скачать')
})

test('смена примера отменяет незавершённое скачивание', async ({ page }) => {
  let finish!: () => void
  const hold = new Promise<void>((resolve) => {
    finish = resolve
  })
  const downloads: Download[] = []
  page.on('download', (file) => downloads.push(file))
  await page.route('**/invoice-demo.pdf', async (route) => {
    await hold
    await route.continue()
  })
  const requested = page.waitForRequest('**/invoice-demo.pdf')
  await button(page, /Скачать счёт/).click()
  await requested
  await expect(button(page, /Загружаем/)).toBeVisible()
  await sample(page, /Счёт оплачен/)
  finish()
  await expect(bill(page)).toContainText('Оплачен')
  await expect(button(page, /Скачать счёт/)).toHaveCount(0)
  await button(page, /К исходной заявке/).click()
  await expect(button(page, /Скачать счёт/)).toBeVisible()
  expect(downloads).toHaveLength(0)
})

test('шесть примеров, уточнение, отдельная оплата и возврат к исходной заявке', async ({
  page,
}) => {
  await sample(page, /Заявка получена/)
  await expect(page.getByText('Стоимость пока неизвестна')).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText('₽')
  await button(page, /Подобраны 0/).click()
  await expect(page.getByText('Пока ничего не подобрано')).toBeVisible()
  await sample(page, /Начали подбор/)
  await expect(page.locator('[data-line]')).toHaveCount(10)
  await expect(page.getByRole('region', { name: 'Стоимость заявки' })).toContainText('50 184 ₽')
  await sample(page, /Нужно уточнение/)
  await expect(page.getByText(/От вас пока ничего/)).toHaveCount(0)
  await button(page, /К вопросу/).click()
  await expect(modal(page)).toContainText('подойдёт ПВХ?')
  await button(page, /Да, ПВХ подходит/).click()
  await expect(page.getByText(/Ответ сохранён/)).toBeVisible()
  await expect(page.getByText(/Продолжаем подбор/)).toBeVisible()
  await expect(page.locator('[data-status=matched]')).toHaveCount(3)
  await sample(page, /Счёт оплачен/)
  await expect(bill(page)).toContainText('Оплачен')
  await expect(row(page, 10)).toContainText('Вне итога')
  await expect(button(page, /Скачать счёт/)).toHaveCount(0)
  await sample(page, /Предложение готово/)
  await expect(bill(page)).toContainText('131 786 ₽')
  await expect(page.getByText(/Предложение на/)).toContainText('137 786 ₽')
  await expect(row(page, 10)).toContainText('6 000 ₽')
  await expect(row(page, 10)).toContainText('Не входит в этот счёт')
  await expect(button(page, /Скачать счёт/)).toHaveCount(0)
  await button(page, /В подборе 0/).click()
  await expect(page.getByText('Все товары подобраны')).toBeVisible()
  await button(page, /К исходной заявке/).click()
  await expect(page.locator('[data-status=matched]')).toHaveCount(9)
  await expect(button(page, /Скачать счёт/)).toBeVisible()
  await sample(page, /Начали подбор/)
  await page.reload()
  await expect(bill(page)).toContainText('Не оплачен')
})

test('ответ остаётся у этого посетителя до перезапуска примера', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000)
  await sample(page, /Нужно уточнение/)
  await row(page, 10).click()
  await audit(page)
  await button(page, /Нужен другой материал/).click()
  await expect(page.getByText(/Ищем другой материал/)).toBeVisible()
  await page.reload()
  await expect(bill(page)).toContainText('131 786 ₽')
  await sample(page, /Нужно уточнение/)
  await expect(page.getByText(/Ищем другой материал/)).toBeVisible()
  await expect(button(page, /К вопросу/)).toHaveCount(0)
  const guest = await browser.newPage({ baseURL: baseURL! })
  try {
    await guest.goto('/')
    await sample(guest, /Нужно уточнение/)
    await expect(button(guest, /К вопросу/)).toBeVisible()
    await expect(guest.getByText(/Ищем другой материал/)).toHaveCount(0)
  } finally {
    await guest.close()
  }
  await button(page, /Пройти заново/).click()
  await expect(button(page, /К вопросу/)).toBeVisible()
  await button(page, /К вопросу/).click()
  await button(page, /Да, ПВХ подходит/).click()
  await expect(page.getByText(/ПВХ подходит\./)).toBeVisible()
  await expect(row(page, 10)).toContainText('Вне итога')
})

test('повтор после обрыва связи получает уже сохранённый ответ', async ({ page }) => {
  await sample(page, /Нужно уточнение/)
  await button(page, /К вопросу/).click()
  await page.route(
    '**/api/orders/853933/clarification',
    async (route) => {
      const saved = await route.fetch()
      expect(saved.status()).toBe(200)
      await route.fulfill({ status: 503, json: { error: 'unavailable' } })
    },
    { times: 1 },
  )
  await button(page, /Да, ПВХ подходит/).click()
  await expect(modal(page).getByRole('alert')).toContainText('Не удалось подтвердить')
  await expect(page.getByText(/Ответ сохранён/)).toHaveCount(0)
  await button(page, /Повторить/).click()
  await expect(page.getByText(/Ответ сохранён/)).toBeVisible()
  await expect(page.getByText(/ПВХ подходит\./)).toBeVisible()
})

test('ошибка при загрузке заявки не превращается в пустой заказ', async ({ page }) => {
  await page.route('**/api/orders/853933', (route) =>
    route.fulfill({ status: 503, json: { error: 'unavailable' } }),
  )
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить заявку')
  await expect(page.locator('[data-line]')).toHaveCount(0)
  await expect(button(page, /Скачать счёт/)).toHaveCount(0)
  await page.unroute('**/api/orders/853933')
  await button(page, /Повторить/).click()
  await expect(bill(page)).toContainText('131 786 ₽')
})

test('доступность основного экрана и меню примеров', async ({ page }) => {
  await audit(page)
  await button(page, /Демо-режим/).click()
  await expect(modal(page)).toBeVisible()
  await audit(page)
})

test.describe('Узкий экран', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' })
  test('этапы, неподобранный товар, реквизиты и закреплённый счёт', async ({ page }) => {
    await audit(page)
    await button(page, /Ход заявки/).tap()
    await expect(modal(page)).toContainText('Предложение готово')
    await button(page, /Понятно/).tap()
    await button(page, /В подборе 1/).tap()
    await row(page, 10).tap()
    await expect(modal(page)).toContainText('Пока неизвестна')
    await audit(page)
    await button(page, /Закрыть/).tap()
    await button(page, /Все 10/).tap()
    await row(page, 7).scrollIntoViewIfNeeded()
    const quick = page.getByRole('region', { name: 'Учебный счёт' })
    await expect(quick).toBeInViewport()
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      quick.getByRole('button', { name: /Скачать/ }).tap(),
    ])
    await checkFile(file)
    await button(page, /Реквизиты плательщика ООО/).tap()
    await expect(modal(page)).toContainText('buyer@example.com')
    await button(page, /Закрыть/).tap()
  })
})
