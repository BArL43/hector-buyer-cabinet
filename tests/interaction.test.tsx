// @vitest-environment jsdom
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { render, screen, within, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../src/App'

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

function setup() {
  const user = userEvent.setup()
  const { container } = render(<App />)
  const rows = () => container.querySelectorAll('[data-line]')
  const click = (name: RegExp) => user.click(screen.getByRole('button', { name }))
  async function choose(name: RegExp) {
    await click(/Демо-режим/)
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name }))
  }
  return { user, rows, click, choose }
}

it('выделяет ожидающую строку и сохраняет общую сумму', async () => {
  const { rows, click } = setup()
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
  const { click } = setup()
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
  const { user, click, rows } = setup()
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

it('после ответа показывает продолжение подбора без отправки', async () => {
  const { choose, click } = setup()
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  await choose(/Нужно уточнение/)
  expect(screen.queryByText(/От вас пока ничего/)).not.toBeInTheDocument()
  await click(/К вопросу/)
  await click(/Показать пример ответа/)
  expect(screen.getByText(/ПВХ подходит/)).toBeVisible()
  await click(/Показать подбор после ответа/)
  expect(screen.getByText(/Ответ остался в демо/)).toBeVisible()
  expect(screen.getByRole('region', { name: 'Стоимость заявки' })).toHaveTextContent('50 184 ₽')
  expect(request).not.toHaveBeenCalled()
})

it('различает оценку всех товаров и состав старого счёта', async () => {
  const { choose, click, rows } = setup()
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
  const { click } = setup()
  const request = vi.fn().mockRejectedValue(new Error('offline'))
  vi.stubGlobal('fetch', request)
  await click(/Скачать счёт/)
  expect(await screen.findByText(/Не удалось скачать/)).toBeVisible()
  await click(/Повторить/)
  expect(request).toHaveBeenCalledTimes(2)
})
