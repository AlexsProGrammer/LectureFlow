import { defineConfig, devices } from '@playwright/test'
import { applyTestEnv, testEnv } from '../backend/test/testEnv.js'
import { API_PORT, API_URL, WEB_PORT, WEB_URL } from './urls.js'

// Throws unless the services from docker-compose.test.yml are the target.
applyTestEnv()

export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: WEB_URL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'pnpm --filter @lectureflow/backend test:prepare && pnpm --filter @lectureflow/backend start',
      url: `${API_URL}/health`,
      env: { ...testEnv, APP_PORT: String(API_PORT), FRONTEND_URL: WEB_URL },
      reuseExistingServer: false,
    },
    {
      // Tests the production build, in its own folder so frontend/dist stays untouched.
      command: [
        'pnpm --filter @lectureflow/frontend exec vite build --outDir ../e2e/.dist --emptyOutDir',
        `pnpm --filter @lectureflow/frontend exec vite preview --outDir ../e2e/.dist --port ${WEB_PORT} --strictPort`,
      ].join(' && '),
      url: WEB_URL,
      env: { VITE_API_URL: `${API_URL}/api` },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
