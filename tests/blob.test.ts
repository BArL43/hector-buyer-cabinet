import { beforeEach, expect, it, vi } from 'vitest'
import { privateAnswers } from '../server/blob'
import { recordKey } from '../server/answers'

const storage = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@vercel/blob', () => storage)
const key = recordKey('1'.repeat(32))
const path = `answers/v1/${key}.json`

function stored(value: string) {
  return { statusCode: 200, stream: Response.json(value).body }
}

beforeEach(() => vi.resetAllMocks())

it('пишет только вариант ответа в закрытый объект с ограниченным сроком хранения', async () => {
  await expect(privateAnswers.insert(key, 'pvc', Date.now() + 60000)).resolves.toBe('pvc')
  expect(storage.put).toHaveBeenCalledWith(
    path,
    '"pvc"',
    expect.objectContaining({
      access: 'private',
      ttlDays: 1,
      allowOverwrite: false,
      addRandomSuffix: false,
    }),
  )
  expect(storage.get).not.toHaveBeenCalled()
})

it('при повторной отправке читает уже принятое решение без кеша', async () => {
  storage.put.mockRejectedValueOnce(new Error('conflict'))
  storage.get.mockResolvedValueOnce(stored('other'))
  await expect(privateAnswers.insert(key, 'pvc', Date.now() + 60000)).resolves.toBe('other')
  expect(storage.put).toHaveBeenCalledTimes(1)
  expect(storage.get).toHaveBeenCalledWith(
    path,
    expect.objectContaining({ access: 'private', useCache: false }),
  )
})

it('не подтверждает потерянную запись и не подменяет повреждённый ответ', async () => {
  storage.put.mockRejectedValueOnce(new Error('offline'))
  storage.get.mockResolvedValueOnce(null)
  await expect(privateAnswers.insert(key, 'pvc', Date.now() + 60000)).rejects.toThrow('offline')
  storage.get.mockResolvedValueOnce(stored('invalid'))
  await expect(privateAnswers.read(key)).rejects.toThrow()
  storage.get.mockResolvedValueOnce(null)
  await expect(privateAnswers.read(key)).resolves.toBeNull()
})
