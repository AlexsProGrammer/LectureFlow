import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { PASSWORD, USERNAME } from '../urls.js'

// The app starts in German, so labels are read from the translation file.
const de = JSON.parse(
  readFileSync(new URL('../../frontend/src/i18n/locales/de.json', import.meta.url), 'utf8'),
)

// Against a deployment this checks the Content Security Policy on every page.
test('every page renders without console errors', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`${page.url()}: ${message.text()}`)
  })
  page.on('pageerror', (error) => problems.push(`${page.url()}: ${error.message}`))

  const visit = async (path: string) => {
    await page.goto(path)
    await expect(page.locator('#root > *').first()).toBeVisible()
    await page.waitForLoadState('networkidle')
  }

  await visit('/')
  await visit('/admin/setup')
  await visit('/admin/login')
  await page.locator('#username').fill(USERNAME)
  await page.locator('#password').fill(PASSWORD)
  await page.locator('button[type="submit"]').click()
  await expect(page).toHaveURL(/\/admin$/)
  // The login lives in a cookie, so these loads stay logged in.
  await visit('/admin')
  await visit('/admin/quizzes')
  await visit('/admin/quizzes/new')
  await visit('/admin/account')
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain('token')

  // A protected page remembers its address across the login.
  await page.context().clearCookies()
  await page.goto('/admin/quizzes')
  await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin%2Fquizzes$/)
  await page.locator('#username').fill(USERNAME)
  await page.locator('#password').fill(PASSWORD)
  await page.locator('button[type="submit"]').click()
  await expect(page).toHaveURL(/\/admin\/quizzes$/)

  // Without the backend an error is shown, and "Try again" recovers.
  await page.route('**/api/**', (route) => route.abort())
  await page.goto('/admin')
  await expect(page.getByRole('button', { name: de.common.retry })).toBeVisible()
  await page.unroute('**/api/**')
  problems.length = 0 // the aborted requests were on purpose
  await page.getByRole('button', { name: de.common.retry }).click()
  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  // Both ways of logging out end at the login page and stay logged out.
  const loggedOut = async () => {
    await expect(page).toHaveURL(/\/admin\/login/)
    await page.goto('/admin')
    await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin$/)
  }
  await page.getByRole('button', { name: de.admin.layout.logout, exact: true }).click()
  await loggedOut()
  await page.locator('#username').fill(USERNAME)
  await page.locator('#password').fill(PASSWORD)
  await page.locator('button[type="submit"]').click()
  await expect(page).toHaveURL(/\/admin$/)
  await page.goto('/admin/account')
  await page.getByRole('button', { name: de.admin.account.logoutAll }).click()
  await loggedOut()

  expect(problems).toEqual([])
})
