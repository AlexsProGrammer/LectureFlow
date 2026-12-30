import { defineConfig, devices } from '@playwright/test'
import { applyTestEnv, testEnv } from '../backend/test/testEnv.js'
import { API_PORT, API_URL, EXTERNAL_URL, WEB_PORT, WEB_URL } from './urls.js'

// Local runs throw unless the services from docker-compose.test.yml are the target.
if (!EXTERNAL_URL) applyTestEnv()

export default defineConfig({
  testDir: './tests',
  globalSetup: './setup.ts',
  // All files share one server.
  workers: 1,
  timeout: 90_000,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  // The app follows the browser; the tests read the German texts.
  use: { baseURL: WEB_URL, trace: 'retain-on-failure', locale: 'de-DE' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], locale: 'de-DE' } }],
  webServer: EXTERNAL_URL ? [] : [
    {
      command: 'pnpm --filter @lectureflow/backend test:prepare && pnpm --filter @lectureflow/backend start',
      url: `${API_URL}/health`,
      env: { ...testEnv, APP_PORT: String(API_PORT) },
      reuseExistingServer: false,
    },
    {
      // Tests the production build, in its own folder so frontend/dist stays untouched.
      command: [
        'pnpm --filter @lectureflow/frontend exec vite build --outDir ../e2e/.dist --emptyOutDir',
        `pnpm --filter @lectureflow/frontend exec vite preview --outDir ../e2e/.dist --port ${WEB_PORT} --strictPort`,
      ].join(' && '),
      url: WEB_URL,
      // The preview server proxies to the backend like Caddy does.
      // `applyTestEnv` set NODE_ENV=test, which would build React in development mode.
      env: { APP_PORT: String(API_PORT), NODE_ENV: 'production' },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
