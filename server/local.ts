import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { getRequestListener } from '@hono/node-server'
import type { Plugin, ViteDevServer, PreviewServer } from 'vite'
import { createApi } from './api.ts'
import { localWorkspaces } from './workspaceStore.ts'
import { localAnswers } from './answers.ts'
import { documentUrl } from '../src/domain/scenarios.ts'

function mount(server: ViteDevServer | PreviewServer) {
  const file = '.runtime/local.key'
  if (!existsSync(file))
    writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' })
  const db = new DatabaseSync('.runtime/catalog.sqlite', { readOnly: true })
  const replies = new DatabaseSync('.runtime/answers.sqlite')
  const api = createApi({
    db,
    answers: localAnswers(replies),
    store: localWorkspaces(replies),
    secret: readFileSync(file, 'utf8'),
    secure: false,
  })
  const handle = getRequestListener(api.fetch)
  server.middlewares.use((req, res, next) => {
    // Ссылки из исходного JSON и первой статической версии демо.
    if (req.url === '/materials/invoice-demo.pdf' || req.url === '/materials/invoice-preview.png') {
      const name = req.url.endsWith('.pdf') ? 'invoice-demo.pdf' : 'invoice-preview.png'
      res.writeHead(307, { Location: documentUrl('DEMO-853933', name) })
      res.end()
    } else if (req.url?.startsWith('/api/')) void handle(req, res)
    else {
      if (/^\/(manager|buyer)\/?(\?|$)/.test(req.url ?? '')) req.url = '/workspace.html'
      next()
    }
  })
  server.httpServer?.once('close', () => {
    db.close()
    replies.close()
  })
}

export const localApi: Plugin = {
  name: 'cabinet-api',
  configureServer: mount,
  configurePreviewServer: mount,
}
