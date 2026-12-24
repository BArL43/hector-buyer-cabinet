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
