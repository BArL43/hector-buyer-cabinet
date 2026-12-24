import { readFileSync } from 'node:fs'
import { afterEach, vi, it, expect } from 'vitest'
import { fetchInvoice } from '../src/hooks/useInvoice'
import { originalBill } from '../src/domain/order'

const bytes = readFileSync(new URL('../public/materials/invoice-demo.pdf', import.meta.url))
const headers = { 'Content-Type': 'application/pdf' }
afterEach(() => vi.unstubAllGlobals())

it('скачивает байты исходного файла и передаёт сигнал отмены', async () => {
  const signal = new AbortController().signal
  const request = vi.fn().mockResolvedValue(new Response(bytes, { headers }))
  vi.stubGlobal('fetch', request)
  const file = await fetchInvoice(signal)
  expect(request).toHaveBeenCalledWith(originalBill.url, { signal, cache: 'no-store' })
  expect(file.type).toBe('application/pdf')
  expect(Buffer.from(await file.arrayBuffer()).equals(bytes)).toBe(true)
})

it.each([
  new Response('', { status: 404 }),
  new Response('<html>error</html>', { headers: { 'Content-Type': 'text/html' } }),
  new Response(bytes.subarray(0, bytes.length - 1), { headers }),
])('отклоняет неподходящий ответ %s', async (response) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
  await expect(fetchInvoice(new AbortController().signal)).rejects.toThrow()
})
