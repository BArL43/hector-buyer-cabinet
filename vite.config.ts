import { defineConfig } from 'vitest/config'
import { localApi } from './server/local.ts'
import react from '@vitejs/plugin-react'

export default defineConfig({
  appType: 'mpa',
  build: { rolldownOptions: { input: ['index.html', 'workspace.html'] } },
  plugins: [react(), !process.env.VITEST && localApi],
  // Vitest загружает серверные модули напрямую для тестов компонентов в jsdom.
  server: process.env.VITEST
    ? {}
    : {
        fs: {
          deny: [
            '.env',
            '.env.*',
            '*.{crt,pem}',
            '**/.git/**',
            '**/.runtime/**',
            '**/data/**',
            '**/server/**',
            '**/api/**',
          ],
        },
        watch: { ignored: ['**/.runtime/**'] },
      },
  test: {
    include: ['tests/*.test.{ts,tsx}'],
    setupFiles: ['./tests/setup.ts'],
  },
})
