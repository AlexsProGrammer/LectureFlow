import { expect, test } from '@playwright/test'
import { PASSWORD, USERNAME } from '../urls.js'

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
  // The login token lives in sessionStorage, so these loads stay logged in.
  await visit('/admin')
  await visit('/admin/quizzes')
  await visit('/admin/quizzes/new')

  expect(problems).toEqual([])
})
