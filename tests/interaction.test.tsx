// @vitest-environment jsdom
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { render, screen, within, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../src/App'
import { DatabaseSync } from 'node:sqlite'
import { readOrder, DEMO_BUYER } from '../server/catalog'
import { scenario } from '../server/proposal'
import { scenarioName, orderPath } from '../src/domain/scenarios'

const db = new DatabaseSync('.runtime/catalog.sqlite', { readOnly: true })
const order = readOrder(db, DEMO_BUYER, '853933')!
db.close()
function mockApi(path: string, options: RequestInit) {
  const url = new URL(path, 'https://demo.invalid')
  const mode = url.pathname.endsWith('/clarification')
    ? 'question'
    : scenarioName.parse(url.searchParams.get('demo') ?? 'original')
  const state =
    mode === 'question'
      ? { attempt: '1'.repeat(32), answer: options.body ? ('pvc' as const) : null }
      : undefined
  return Promise.resolve(Response.json(scenario(order, mode, state)))
}

beforeEach(() => {
  // Геометрия, модальность и жесты проверяются в реальных движках Playwright.
  class Observer {
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.stubGlobal('ResizeObserver', Observer)
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn() }))
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('fetch', vi.fn(mockApi))
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  HTMLElement.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function setup() {
  const user = userEvent.setup()
  const { container } = render(<App />)
  await screen.findByRole('heading', { level: 1 })
  const rows = () => container.querySelectorAll('[data-line]')
  const click = (name: RegExp) => user.click(screen.getByRole('button', { name }))
  async function choose(name: RegExp) {
    await click(/Демо-режим/)
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name }))
  }
  return { user, rows, click, choose }
}

it('выделяет ожидающую строку и сохраняет общую сумму', async () => {
  const { rows, click } = await setup()
  expect(rows()).toHaveLength(10)
  await click(/^тройник DN160/)
  expect(rows()).toHaveLength(1)
  const last = screen.getByRole('button', { name: /Позиция 10/ })
  expect(last).toHaveTextContent(/Цена уточняется/)
  expect(last).toHaveTextContent(/Вне итога/)
  expect(last).not.toHaveTextContent('₽')
  expect(screen.getByRole('region', { name: 'Счёт DEMO-853933' })).toHaveTextContent('131 786 ₽')
  await click(/Подобраны 9/)
  expect(rows()).toHaveLength(9)
})

it('показывает реквизиты и расчёт по выбранному товару', async () => {
  const { click } = await setup()
  await click(/Позиция 1\./)
  const modal = screen.getByRole('dialog')
  expect(modal).toHaveTextContent('DEMO-001')
  expect(modal).toHaveTextContent('8 шт.')
  expect(modal).toHaveTextContent('2 038 ₽')
  expect(modal).toHaveTextContent('16 304 ₽')
  await click(/Закрыть/)
  await click(/Реквизиты плательщика\. ООО/)
  expect(screen.getByRole('dialog')).toHaveTextContent('0000000000')
  expect(screen.getByRole('dialog')).toHaveTextContent('buyer@example.com')
})

it('ищет по артикулу и позволяет сбросить пустой результат', async () => {
  const { user, click, rows } = await setup()
  await click(/Поиск товара/)
  const box = screen.getByRole('searchbox')
  await user.type(box, 'demo-009')
  expect(rows()).toHaveLength(1)
  expect(rows().item(0)).toHaveTextContent('Клапан обратный')
  await user.type(box, 'x')
  expect(rows()).toHaveLength(0)
  await click(/Показать все товары/)
  expect(rows()).toHaveLength(10)
})

it('после ответа получает со своего API продолжение подбора', async () => {
  const { choose, click } = await setup()
  await choose(/Нужно уточнение/)
  expect(screen.queryByText(/От вас пока ничего/)).not.toBeInTheDocument()
  await click(/К вопросу/)
  await click(/Да, ПВХ подходит/)
  expect(await screen.findByText(/Ответ сохранён/)).toBeVisible()
  expect(screen.getByRole('region', { name: 'Стоимость заявки' })).toHaveTextContent('50 184 ₽')
  expect(fetch).toHaveBeenCalledWith(
    orderPath + '/clarification',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ action: 'answer', choice: 'pvc', attempt: '1'.repeat(32) }),
    }),
  )
})

it('при конфликте повторно запрашивает выбор вместо перезаписи из другой вкладки', async () => {
  const { choose, click } = await setup()
  await choose(/Нужно уточнение/)
  await click(/К вопросу/)
  vi.mocked(fetch).mockResolvedValueOnce(
    Response.json({ error: 'already_answered' }, { status: 409 }),
  )
  await click(/Да, ПВХ подходит/)
  expect(await screen.findByRole('alert')).toHaveTextContent('В другой вкладке')
  vi.mocked(fetch).mockResolvedValueOnce(
    Response.json(scenario(order, 'question', { attempt: '1'.repeat(32), answer: 'other' })),
  )
  await click(/Повторить/)
  expect(await screen.findByText(/Ищем другой материал/)).toBeVisible()
  const [path, init] = vi.mocked(fetch).mock.calls.at(-1)!
  expect(path).toBe(orderPath + '?demo=question')
  expect(init?.method).toBeUndefined()
})

it('различает оценку всех товаров и состав старого счёта', async () => {
  const { choose, click, rows } = await setup()
  await click(/В подборе 1/)
  await choose(/Предложение готово/)
  expect(rows()).toHaveLength(10)
  expect(screen.getByRole('region', { name: 'Счёт DEMO-853933' })).toHaveTextContent('131 786 ₽')
  expect(screen.getByText(/Предложение на/)).toHaveTextContent('137 786 ₽')
  expect(screen.queryByRole('button', { name: /Скачать/ })).not.toBeInTheDocument()
  await click(/В подборе 0/)
  expect(screen.getByText('Все товары подобраны')).toBeInTheDocument()
  await click(/К исходной заявке/)
  expect(screen.getByRole('button', { name: /Скачать счёт/ })).toBeEnabled()
  expect(rows()).toHaveLength(10)
})

it('после сбоя сети позволяет снова запросить файл', async () => {
  const { click } = await setup()
  const request = vi.fn().mockRejectedValue(new Error('offline'))
  vi.stubGlobal('fetch', request)
  await click(/Скачать счёт/)
  expect(await screen.findByText(/Не удалось скачать/)).toBeVisible()
  await click(/Повторить/)
  expect(request).toHaveBeenCalledTimes(2)
})

it('после сбоя API даёт повторить запрос и не выводит выдуманный итог', async () => {
  const user = userEvent.setup()
  vi.mocked(fetch).mockResolvedValueOnce(new Response('offline', { status: 503 }))
  render(<App />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось загрузить заявку')
  expect(screen.queryByText(/131.786/)).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Повторить' }))
  expect(await screen.findByRole('heading', { level: 1 })).toBeVisible()
})
