import type { DatabaseSync } from 'node:sqlite'
import { recordSchema, type RecordState } from './workflow.ts'

export type Entry = { state: RecordState; tag: string }
export interface WorkspaceStore {
  read(key: string): Promise<Entry | null>
  // compare-and-swap: только один из двух запросов с одной версией меняет запись.
  save(key: string, expected: string | null, next: RecordState, expires: number): Promise<boolean>
}

export function localWorkspaces(db: DatabaseSync): WorkspaceStore {
  db.exec(`CREATE TABLE IF NOT EXISTS workspaces(
    id TEXT PRIMARY KEY, revision INTEGER NOT NULL, data TEXT NOT NULL, expires INTEGER NOT NULL
  ) STRICT`)
  const get = db.prepare('SELECT revision,data FROM workspaces WHERE id=? AND expires>?')
  const start = db.prepare('INSERT INTO workspaces VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING')
  const update = db.prepare(
    'UPDATE workspaces SET revision=?,data=? WHERE id=? AND revision=? AND expires>?',
  )
  const cleanup = db.prepare('DELETE FROM workspaces WHERE expires<=?')
  cleanup.run(Date.now())
  return {
    async read(key) {
      const row = get.get(key, Date.now())
      if (!row) return null
      return { state: recordSchema.parse(JSON.parse(String(row.data))), tag: String(row.revision) }
    },
    async save(key, tag, next, expires) {
      const now = Date.now()
      if (expires <= now) return false
      cleanup.run(now)
      const json = JSON.stringify(next)
      const result =
        tag === null
          ? start.run(key, next.revision, json, expires)
          : update.run(next.revision, json, key, Number(tag), now)
      return result.changes === 1
    },
  }
}
