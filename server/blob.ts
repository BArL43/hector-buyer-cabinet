import { isDeepStrictEqual } from 'node:util'
import type { WorkspaceStore } from './workspaceStore.ts'
import { recordSchema } from './workflow.ts'
import { get, put } from '@vercel/blob'
import { answerChoice, type Answer } from '../src/domain/scenarios.ts'
import type { Answers } from './answers.ts'

// Имена объектов не содержат cookie или персональных данных.
function path(key: string) {
  return `answers/v1/${key}.json`
}

async function read(key: string): Promise<Answer | null> {
  const result = await get(path(key), {
    access: 'private',
    useCache: false,
    abortSignal: AbortSignal.timeout(4000),
  })
  if (!result) return null
  if (result.statusCode !== 200) throw new Error('Ответ недоступен')
  return answerChoice.parse(await new Response(result.stream).json())
}

export const privateAnswers: Answers = {
  read,
  async insert(key, choice) {
    try {
      await put(path(key), JSON.stringify(choice), {
        access: 'private',
        contentType: 'application/json',
        allowOverwrite: false,
        addRandomSuffix: false,
        ttlDays: 1,
        abortSignal: AbortSignal.timeout(4500),
      })
      return choice
    } catch (err) {
      // Сеть могла прерваться после записи. Повтор сверяем с сохранённым значением.
      const current = await read(key)
      if (current) return current
      throw err
    }
  },
}

const workspacePath = (key: string) => 'workspaces/v1/' + key + '.json'
export const privateWorkspaces: WorkspaceStore = {
  async read(key) {
    const data = await get(workspacePath(key), {
      access: 'private',
      useCache: false,
      // Сжатый ответ с PDF получает слабый ETag, непригодный для ifMatch.
      headers: { 'Accept-Encoding': 'identity' },
      abortSignal: AbortSignal.timeout(3700),
    })
    if (!data) return null
    if (data.statusCode !== 200 || !data.blob.etag) throw new Error('Нет версии заявки')
    return {
      state: recordSchema.parse(await new Response(data.stream).json()),
      tag: data.blob.etag,
    }
  },
  async save(key, tag, next, expires) {
    if (expires <= Date.now()) return false
    try {
      await put(workspacePath(key), JSON.stringify(next), {
        access: 'private',
        contentType: 'application/json',
        ttlDays: 1,
        addRandomSuffix: false,
        ...(tag === null ? { allowOverwrite: false } : { ifMatch: tag }),
        abortSignal: AbortSignal.timeout(4300),
      })
      return true
    } catch (error) {
      // Запись могла успеть пройти до сетевой ошибки. Не повторяем её вслепую.
      const latest = await privateWorkspaces.read(key)
      if (latest && latest.tag !== tag) return isDeepStrictEqual(latest.state, next)
      throw error
    }
  },
}
