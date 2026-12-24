import { defineConfig } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'

// На чистой macOS Firefox может искать каталог профилей даже в headless-режиме.
// Для тестов выделяем отдельный каталог и не трогаем профиль пользователя.
function firefoxLaunchOptions() {
  if (process.platform !== 'darwin') return {}
  // macOS защищает создаваемые Firefox каталоги Documents и Downloads от удаления.
  // Профиль за пределами проекта не мешает повторному npm ci.
  const home = resolve(tmpdir(), 'hector-buyer-cabinet-playwright', 'firefox')
  for (const dir of ['Application Support', 'Caches']) {
    mkdirSync(resolve(home, 'Library', dir, 'Firefox/Profiles'), { recursive: true })
  }
  return {
    env: {
      HOME: home,
      CFFIXED_USER_HOME: home,
      PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
      TMPDIR: tmpdir(),
      LANG: 'en_US.UTF-8',
    },
  }
}

const target = process.env.DEMO_URL
const local = 'http://127.0.0.1:4173'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45000,
  expect: { timeout: 7000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  reporter: 'list',
  use: {
    baseURL: target || local,
    viewport: { width: 1440, height: 900 },
    locale: 'ru-RU',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
    { name: 'firefox', use: { browserName: 'firefox', launchOptions: firefoxLaunchOptions() } },
  ],
  ...(!target && {
    webServer: {
      command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
      url: local,
      timeout: 20000,
      reuseExistingServer: false,
    },
  }),
})
