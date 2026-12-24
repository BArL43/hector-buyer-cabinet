import { createHash } from 'node:crypto'
import { type DatabaseSync } from 'node:sqlite'
import { answerChoice, type Answer } from '../src/domain/scenarios.ts'

export const lifetime = 24 * 60 * 60
export function recordKey(attempt: string) {
  return createHash('sha256')
    .update('853933:material:10:v1:' + attempt)
    .digest('hex')
}

export interface Answers {
  read(key: string): Promise<Answer | null>
  // Возвращает решение, которое записалось первым, в том числе при повторе.
  insert(key: string, choice: Answer, expires: number): Promise<Answer>
}

export function localAnswers(db: DatabaseSync): Answers {
  db.exec(`CREATE TABLE IF NOT EXISTS answers (
   id TEXT PRIMARY KEY,
   choice TEXT NOT NULL CHECK (choice IN ('pvc','other')),
   expires INTEGER NOT NULL
 ) STRICT`)
  const lookup = db.prepare('SELECT choice FROM answers WHERE id=? AND expires>?')
  const put = db.prepare('INSERT INTO answers VALUES (?,?,?) ON CONFLICT(id) DO NOTHING')
  const purge = db.prepare('DELETE FROM answers WHERE expires<=?')
  purge.run(Date.now())
  const read = (key: string) => {
    const row = lookup.get(key, Date.now())
    return row ? answerChoice.parse(row.choice) : null
  }
  return {
    async read(key) {
      return read(key)
    },
    async insert(key, choice, expires) {
      purge.run(Date.now())
      put.run(key, choice, expires)
      return answerChoice.parse(read(key))
    },
  }
}
