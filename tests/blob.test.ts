import { beforeEach, expect, it, vi } from 'vitest'
import { privateAnswers, privateWorkspaces } from '../server/blob'
import { initial, type RecordState } from '../server/workflow'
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

function snapshot(state: RecordState, etag: string) {
  return { statusCode: 200, stream: Response.json(state).body, blob: { etag } }
}

it('создаёт закрытую рабочую копию и обновляет её по версии хранилища', async () => {
  const next = { ...initial(), revision: 1, waiting: true }
  const expires = Date.now() + 60000
  const location = 'workspaces/v1/' + key + '.json'
  await expect(privateWorkspaces.save(key, null, next, expires)).resolves.toBe(true)
  expect(storage.put).toHaveBeenCalledWith(
    location,
    JSON.stringify(next),
    expect.objectContaining({
      access: 'private',
      ttlDays: 1,
      addRandomSuffix: false,
      allowOverwrite: false,
    }),
  )
  storage.get.mockResolvedValueOnce(snapshot(next, 'first'))
  await expect(privateWorkspaces.read(key)).resolves.toEqual({ state: next, tag: 'first' })
  expect(storage.get).toHaveBeenCalledWith(
    location,
    expect.objectContaining({ access: 'private', useCache: false }),
  )
  const cancelled = { ...initial(), revision: 2 }
  await expect(privateWorkspaces.save(key, 'first', cancelled, expires)).resolves.toBe(true)
  expect(storage.put).toHaveBeenLastCalledWith(
    location,
    JSON.stringify(cancelled),
    expect.objectContaining({ ifMatch: 'first', access: 'private' }),
  )
  await expect(privateWorkspaces.save(key, 'second', next, Date.now() - 1)).resolves.toBe(false)
  expect(storage.put).toHaveBeenCalledTimes(2)
})

it('после обрыва связи различает сохранение, конфликт версий и недоступность хранилища', async () => {
  const next = { ...initial(), revision: 2, waiting: true }
  const save = () => privateWorkspaces.save(key, 'first', next, Date.now() + 60000)
  storage.put.mockRejectedValue(new Error('offline'))
  storage.get.mockResolvedValueOnce(snapshot(next, 'second'))
  await expect(save()).resolves.toBe(true)
  storage.get.mockResolvedValueOnce(snapshot({ ...next, waiting: false }, 'other'))
  await expect(save()).resolves.toBe(false)
  storage.get.mockResolvedValueOnce(snapshot(initial(), 'first'))
  await expect(save()).rejects.toThrow('offline')
  expect(storage.put).toHaveBeenCalledTimes(3)
})

it('запрашивает версию исходного объекта для записи после выпуска PDF', async () => {
  const state = {
    ...initial(),
    revision: 2,
    sequence: 2,
    offer: { material: 'pvc' as const, price: 150000, term: 'fast' as const },
    invoice: {
      at: 1000,
      amount: 13778600,
      digest: 'd'.repeat(64),
      pdf: 'a'.repeat(35000),
      paid: false,
    },
  }
  storage.get.mockImplementation((_path, options) => {
    const compressed = new Headers(options.headers).get('accept-encoding') !== 'identity'
    return snapshot(state, compressed ? 'W/"invoice"' : '"invoice"')
  })
  const current = await privateWorkspaces.read(key)
  expect(current?.tag).toBe('"invoice"')
})

it('узнаёт сохранённое предложение после обрыва связи независимо от порядка полей JSON', async () => {
  const offer = { material: 'pp', term: 'later', price: 189950 } as const
  const next = { ...initial(), revision: 3, offer }
  storage.put.mockRejectedValueOnce(new Error('offline'))
  storage.get.mockResolvedValueOnce(
    snapshot(
      {
        ...next,
        offer: { material: 'pp', price: 189950, term: 'later' },
      },
      '"third"',
    ),
  )
  await expect(privateWorkspaces.save(key, '"second"', next, Date.now() + 60000)).resolves.toBe(
    true,
  )
})
