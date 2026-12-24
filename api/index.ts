import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { createApi } from '../server/api.ts'
import { privateAnswers } from '../server/blob.ts'

const api = createApi({
  db: new DatabaseSync(join(process.cwd(), '.runtime/catalog.sqlite'), { readOnly: true }),
  answers: privateAnswers,
  secret: process.env.HECTOR_SESSION_SECRET ?? '',
  secure: true,
})

export default { fetch: (request: Request) => api.fetch(request) }
