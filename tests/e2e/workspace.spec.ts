import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { AxeBuilder } from '@axe-core/playwright'

const button = (p: Page, name: RegExp) => p.getByRole('button', { name })
const bill = (p: Page) => p.getByRole('region', { name: /Счёт DEMO-/ })
const price = (p: Page) => p.getByRole('textbox', { name: /Цена за штуку/ })
const summary = (p: Page) => p.getByRole('region', { name: 'Расчёт предложения' })
const current = (p: Page) => p.getByRole('heading', { name: /Заявка № 853933/ })
async function audit(p: Page) {
  const { violations } = await new AxeBuilder({ page: p })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) }))).toEqual([])
}
test.beforeEach(async ({ context }) => {
  context.on('page', (p) =>
    p.on('pageerror', (error) => {
      throw error
    }),
  )
})
test('две вкладки от уточнения до нового счёта, отметки оплаты и сброса', async ({
  page: manager,
  context,
}) => {
  test.setTimeout(120_000)
  await manager.goto('/')
  await button(manager, /Демо-режим/).click()
  await manager.getByRole('link', { name: /Панель менеджера/ }).click()
  await expect(manager).toHaveURL(/\/manager$/)
  await expect(price(manager)).toHaveValue('1500')
  const [buyer] = await Promise.all([
    context.waitForEvent('page'),
    manager.getByRole('link', { name: /Кабинет покупателя.*новой вкладке/ }).click(),
  ])
  await expect(bill(buyer)).toContainText('131 786 ₽')
  await expect(buyer.locator('[data-line="10"]')).toContainText('Вне итога')
  await button(manager, /Уточнить материал/).click()
  await button(manager, /Задать вопрос/).click()
  await expect(manager.getByText('Ждём ответа')).toBeVisible()
  await button(buyer, /К вопросу/).click()
  await button(buyer, /Полипропилен/).click()
  await expect(manager.getByText(/Покупатель выбрал полипропилен/)).toBeVisible()
  await expect(manager.getByRole('radio', { name: /ПВХ/ })).toBeDisabled()
  await price(manager).fill('1899,50')
  await manager.getByRole('combobox').selectOption('later')
  await expect(summary(manager)).toContainText('139 384 ₽')
  await expect(buyer.locator('[data-status=matched]')).toHaveCount(9)
  await button(manager, /Опубликовать предложение/).click()
  await expect(buyer.getByText(/Все 10 позиций подобраны/)).toBeVisible()
  await expect(bill(buyer)).toContainText('131 786 ₽')
  const line = buyer.locator('[data-line="10"]')
  await expect(line).toContainText('1 899,50 ₽')
  await expect(line).toContainText('7 598 ₽')
  await expect(line).toContainText('Не входит в этот счёт')
  await expect(line).toContainText('10-12 рабочих дней')
  await button(manager, /Выставить счёт/).click()
  const review = manager.getByRole('dialog')
  await expect(review).toContainText('139 384 ₽')
  await review.getByRole('button', { name: 'Выпустить учебный PDF' }).click()
  await expect(bill(buyer)).toContainText('DEMO-853933-2', { timeout: 18000 })
  await expect(bill(buyer)).toContainText('139 384 ₽')
  await expect(line).not.toContainText('Не входит в этот счёт')
  await expect(button(manager, /^Изменить$/)).toHaveCount(0)
  await buyer.reload()
  await expect(bill(buyer)).toContainText('139 384 ₽')
  const [save] = await Promise.all([
    buyer.waitForEvent('download'),
    bill(buyer)
      .getByRole('button', { name: /Скачать счёт/ })
      .click(),
  ])
  expect(save.suggestedFilename()).toBe('invoice-853933-2.pdf')
  const pdf = await readFile(await save.path())
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
  const meta = await (await context.request.get('/api/workspace/buyer')).json()
  expect(createHash('sha256').update(pdf).digest('hex')).toBe(meta.view.bill.file.sha256)
  await button(manager, /Отметить оплату/).click()
  await button(manager, /Подтвердить отметку/).click()
  await expect(bill(buyer).getByText('Оплачен', { exact: true })).toBeVisible()
  await button(manager, /История и сброс/).click()
  await expect(review).toContainText('Покупатель выбрал полипропилен')
  await review.getByRole('button', { name: 'Начать заново' }).click()
  await button(manager, /Сбросить рабочую копию/).click()
  await expect(bill(buyer)).toContainText('131 786 ₽')
  await expect(line).toContainText('Вне итога')
  await expect(price(manager)).toHaveValue('1500')
})

test('черновик, неверная цена, правка и проверка доступности', async ({ page }) => {
  test.setTimeout(90000)
  await page.goto('/manager')
  await expect(current(page)).toBeVisible()
  await audit(page)
  await price(page).fill('0')
  await expect(page.getByRole('alert')).toContainText('Введите цену')
  await expect(button(page, /Опубликовать/)).toBeDisabled()
  await price(page).fill('1500')
  await button(page, /Опубликовать/).click()
  await button(page, /^Изменить$/).click()
  await expect(button(page, /Сохранить изменения/)).toBeDisabled()
  await price(page).fill('1599.99')
  await expect(summary(page)).toContainText('138 185,96 ₽')
  await button(page, /Сохранить изменения/).click()
  await button(page, /Выставить счёт/).click()
  await expect(page.getByRole('dialog')).toContainText('138 185,96 ₽')
  await audit(page)
  await page.keyboard.press('Escape')
  await expect(button(page, /Выставить счёт/)).toBeFocused()
  await page.goto('/buyer')
  await expect(current(page)).toBeVisible()
  await expect(page.getByText(/Предложение на/)).toContainText('138 185,96 ₽')
  await expect(button(page, /Опубликовать|Выставить счёт/)).toHaveCount(0)
  await audit(page)
  await page.goto('/')
  await expect(page.locator('[data-status=matched]')).toHaveCount(9)
})

test('при недоступности сервера не публикует черновик и позволяет повторить', async ({ page }) => {
  await page.goto('/manager')
  await price(page).fill('1700')
  await page.route(
    '**/api/workspace/manager',
    (route) => route.fulfill({ status: 503, json: { error: 'unavailable' } }),
    { times: 1 },
  )
  await button(page, /Опубликовать/).click()
  await expect(page.getByRole('alert')).toContainText('Не удалось подтвердить')
  await button(page, /Обновить заявку/).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(price(page)).toHaveValue('1700')
  await button(page, /Опубликовать/).click()
  await expect(page.getByText('Предложение опубликовано')).toBeVisible()
})

test('управление на телефоне, отмена запроса и уменьшенное движение', async ({
  browser,
  baseURL,
}) => {
  const p = await browser.newPage({
    baseURL: baseURL!,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  try {
    await p.goto('/manager')
    await button(p, /Уточнить материал/).tap()
    await button(p, /Задать вопрос/).tap()
    await button(p, /Отменить вопрос/).tap()
    await expect(price(p)).toHaveValue('1500')
    await p.getByRole('radio', { name: /Полипропилен/ }).tap()
    await expect(price(p)).toHaveValue('1750')
    await expect(summary(p)).toContainText('138 786 ₽')
    expect(
      await p.evaluate(
        () => document.getAnimations().filter((a) => a.playState === 'running').length,
      ),
    ).toBe(0)
  } finally {
    await p.close()
  }
})

test('при потере ответа проверяет сохранённую цену без второй публикации', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 360, height: 620 })
  await page.goto('/manager')
  await expect(current(page)).toBeVisible()
  const buyer = await context.newPage()
  await buyer.goto('/buyer')
  await expect(bill(buyer)).toContainText('131 786 ₽')
  await page.bringToFront()
  await price(page).fill('1550')
  let writes = 0
  await page.route('**/api/workspace/manager', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    writes++
    const response = await route.fetch()
    expect(response.status()).toBe(200)
    await route.abort()
  })
  await button(page, /Опубликовать/).click()
  await expect(page.getByRole('alert')).toContainText('Не удалось подтвердить')
  await expect(button(page, /Обновить заявку/)).toBeInViewport()
  await expect(buyer.getByText(/Предложение на/)).toContainText('137 986 ₽')
  await button(page, /Обновить заявку/).click()
  await expect(page.getByText('Предложение опубликовано')).toBeVisible()
  await expect(summary(page)).toContainText('137 986 ₽')
  expect(writes).toBe(1)
})

test('смена фокуса не повторяет анимацию прежнего статуса', async ({ page }) => {
  await page.goto('/manager')
  const status = page.getByText('Подбираем товары', { exact: true })
  await status.evaluate(async (element) => {
    await Promise.allSettled(element.getAnimations().map((a) => a.finished))
    element.addEventListener('animationstart', () => element.setAttribute('data-replayed', 'true'))
  })
  await price(page).click()
  await current(page).click()
  await status.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  await expect(status).not.toHaveAttribute('data-replayed', 'true', { timeout: 250 })
})

test('название ссылки смены роли соответствует видимому тексту на телефоне и компьютере', async ({
  page,
}) => {
  for (const [path, href, long, short] of [
    ['/manager', '/buyer', 'Кабинет покупателя', 'Покупатель'],
    ['/buyer', '/manager', 'Панель менеджера', 'Менеджер'],
  ] as const) {
    await page.goto(path)
    const link = page.locator('header a[href="' + href + '"]')
    for (const [width, name] of [
      [390, short],
      [1440, long],
    ] as const) {
      await page.setViewportSize({ width, height: 850 })
      await expect(link.getByText(name, { exact: true })).toBeVisible()
      await expect(link).toHaveAccessibleName(new RegExp('^' + name + '.*новой вкладке'), {
        timeout: 1200,
      })
    }
  }
})
