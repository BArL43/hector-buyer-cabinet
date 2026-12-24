import { expect, test, type Page } from '@playwright/test'

const sizes = [
  320, 350, 352, 360, 375, 383, 384, 385, 386, 390, 414, 430, 480, 568, 640, 767, 768, 769, 820,
  900, 928, 929, 960, 1024, 1104, 1105, 1168, 1280, 1440, 1920, 2560,
]

async function checkRows(page: Page, widths: number[]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 880 })
    const failures = await page.evaluate(() => {
      const problems: string[] = []
      const root = document.documentElement
      if (root.scrollWidth > root.clientWidth + 1) problems.push('Горизонтальная прокрутка')
      for (const el of document.querySelectorAll<HTMLElement>('main strong')) {
        if (!el.textContent?.includes('₽') || !el.clientWidth) continue
        const bounds = el.getBoundingClientRect()
        if (
          bounds.left < -1 ||
          bounds.right > root.clientWidth + 1 ||
          el.scrollWidth > el.clientWidth + 2
        )
          problems.push('Не помещается сумма ' + el.textContent.trim())
      }
      const lines = document.querySelectorAll<HTMLElement>('[data-line]')
      if (lines.length !== 10) problems.push('Число строк изменилось')
      for (const line of lines) {
        const total = line.querySelector(':scope > strong')
        const quantity = total?.previousElementSibling
        if (!total || !quantity) throw new Error('В строке нет данных о количестве и сумме')
        const price = quantity.getBoundingClientRect()
        const sum = total.getBoundingClientRect()
        const overlapX = Math.min(price.right, sum.right) - Math.max(price.left, sum.left)
        const overlapY = Math.min(price.bottom, sum.bottom) - Math.max(price.top, sum.top)
        if (overlapX > 0.5 && overlapY > 0.5)
          problems.push(`Пересечение в строке ${line.dataset.line}`)
        for (const element of [quantity, total]) {
          if (element.scrollWidth > element.clientWidth + 2)
            problems.push(
              `Строка ${line.dataset.line}, ${element === total ? 'итог' : 'расчёт'}: ${element.scrollWidth} px при доступных ${element.clientWidth} px. Шрифт ${getComputedStyle(element).fontSize}.`,
            )
        }
      }
      return problems
    })
    expect(failures, `Ширина ${width} px`).toEqual([])
  }
}

test.use({ reducedMotion: 'reduce' })

test('ширина от 320 до 2560 пикселей во всех шести примерах', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await expect(page.locator('[data-line]')).toHaveCount(10)
  await checkRows(page, sizes)
  for (const name of [
    /Заявка получена/,
    /Начали подбор/,
    /Нужно уточнение/,
    /Счёт оплачен/,
    /Предложение готово/,
  ]) {
    await page.getByRole('button', { name: 'Демо-режим' }).click()
    await page.getByRole('dialog').getByRole('button', { name }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await checkRows(page, sizes)
  }
})

test('увеличенный текст до 200% без пересечения количества и суммы', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/')
  await expect(page.locator('[data-line]')).toHaveCount(10)
  for (const size of [20, 24, 32]) {
    await page.evaluate((value) => {
      document.documentElement.style.fontSize = `${value}px`
    }, size)
    await checkRows(page, sizes)
  }
})

test('панель и новый счёт выдерживают предельную цену на разных экранах', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/manager')
  const price = page.getByRole('textbox', { name: /Цена за штуку/ })
  await price.fill('99999,99')
  await expect(page.getByText('531 785,96 ₽')).toBeVisible()
  await checkRows(page, sizes)
  await page.getByRole('button', { name: 'Опубликовать предложение' }).click()
  await page.getByRole('button', { name: 'Выставить счёт' }).click()
  await page.getByRole('button', { name: 'Выпустить учебный PDF' }).click()
  await expect(page.getByRole('heading', { name: /DEMO-853933-2/ })).toBeVisible({ timeout: 16000 })
  for (const path of ['/manager', '/buyer']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: /DEMO-853933-2/ })).toBeVisible()
    await checkRows(page, sizes)
    // Метрики системного шрифта отличаются на разных устройствах.
    await page.locator('[data-line="10"]').evaluate((line) => {
      const sum = line.querySelector<HTMLElement>(':scope > strong')!
      const price = sum.previousElementSibling as HTMLElement
      for (const el of [price, sum]) {
        el.style.fontFamily = 'Verdana, sans-serif'
        el.style.letterSpacing = '0.06em'
      }
    })
    await checkRows(page, [320, 352, 375, 386, 390, 414, 480, 768, 820, 960, 1440])
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '32px'
    })
    await checkRows(page, [320, 360, 390, 480, 568, 640, 768, 928, 1440, 1920])
    await page.evaluate(() => {
      document.documentElement.style.fontFamily = 'Verdana, sans-serif'
    })
    await checkRows(page, [320, 350, 390, 960, 1560])
  }
})
