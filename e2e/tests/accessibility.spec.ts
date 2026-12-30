import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { apiLogin, createQuiz, createRoom, de, en, openRoom } from '../fixtures.js'
import { clearRequestLimits } from '../requestLimits.js'

test.beforeEach(clearRequestLimits)
test.afterAll(clearRequestLimits)

/** Collects instead of failing at once, to report everything in one run. */
async function scan(page: Page, where: string, found: string[]) {
  await page.waitForLoadState('networkidle')
  const { violations } = await new AxeBuilder({ page }).analyze()
  for (const violation of violations) {
    if (violation.impact !== 'serious' && violation.impact !== 'critical') continue
    found.push(`${where}: ${violation.id} – ${violation.nodes.map((node) => node.target.join(' ')).slice(0, 3).join(' | ')}`)
  }
}

async function newPage(browser: Browser, language: 'de' | 'en', colorScheme: 'light' | 'dark' = 'light') {
  const context = await browser.newContext({
    locale: language === 'de' ? 'de-DE' : 'en-GB',
    colorScheme,
    // Half faded colours would be measured otherwise.
    reducedMotion: 'reduce',
  })
  return context.newPage()
}

for (const [language, colorScheme] of [
  ['de', 'light'],
  ['en', 'light'],
  ['de', 'dark'],
] as const) {
  test(`no serious accessibility problem in ${language}, ${colorScheme}`, async ({ browser }) => {
    const text = language === 'de' ? de : en
    const found: string[] = []
    const host = await newPage(browser, language, colorScheme)

    for (const path of ['/', '/admin/login', '/reset', '/verify']) {
      await host.goto(path)
      await expect(host.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(host.locator('html')).toHaveAttribute('lang', language)
      await scan(host, path, found)
    }

    // Pages that the settings of this server, or its existing accounts, keep shut.
    const closed = await newPage(browser, language, colorScheme)
    await closed.route('**/api/config', async (route) => {
      const config = await (await route.fetch()).json()
      await route.fulfill({ json: { ...config, registrationMode: 'open', mailEnabled: true, roomCreation: 'guests' } })
    })
    await closed.route('**/api/setup/status', (route) => route.fulfill({ json: { hasSuperAdmin: false } }))
    for (const path of ['/', '/register', '/forgot', '/reset#token=x', '/verify#token=x', '/admin/setup']) {
      // A changed `#` alone would not load the page anew.
      await closed.goto('about:blank')
      await closed.goto(path)
      await expect(closed.getByRole('heading', { level: 1 })).toBeVisible()
      await scan(closed, `open ${path}`, found)
    }
    await closed.context().close()

    const admin = await newPage(browser, language, colorScheme)
    await apiLogin(admin.request, 'e2e-super')
    await admin.goto('/admin/users')
    await expect(admin.getByRole('heading', { level: 1 })).toBeVisible()
    await scan(admin, '/admin/users', found)
    await admin.context().close()

    await apiLogin(host.request)
    const quiz = await createQuiz(host.request)
    const code = await createRoom(host.request, 'Accessibility')

    for (const path of ['/admin', '/admin/quizzes', `/admin/quizzes/${quiz.id}/edit`, '/admin/account', '/admin/results']) {
      await host.goto(path)
      await expect(host.getByRole('heading', { level: 1 })).toBeVisible()
      await scan(host, path, found)
    }

    await openRoom(host, code)
    await host.locator('textarea').first().fill('A question?')
    await host.locator('textarea').first().press('Enter')
    await expect(host.getByRole('log').getByText('A question?')).toBeVisible()
    await host.getByRole('button', { name: text.room.poll.create }).click()
    await scan(host, 'poll dialog', found)
    const dialog = host.getByRole('dialog')
    await dialog.getByPlaceholder(text.room.poll.questionPlaceholder).fill('Break now?')
    await dialog.getByPlaceholder('Option 1').fill('Yes')
    await dialog.getByPlaceholder('Option 2').fill('No')
    await dialog.getByRole('button', { name: text.room.poll.submit }).click()
    await scan(host, 'room as host', found)
    await host.getByRole('button', { name: text.room.menu.label }).click()
    await scan(host, 'room menu', found)
    await host.keyboard.press('Escape')

    const student = await newPage(browser, language, colorScheme)
    await openRoom(student, code)
    await student.getByRole('button', { name: 'Yes', exact: true }).click()
    await scan(student, 'room as student', found)

    await host.getByRole('button', { name: text.room.quiz.start }).click()
    await scan(host, 'quiz choice', found)
    await host.getByRole('dialog').getByRole('button', { name: quiz.title }).click()

    await expect(student.getByRole('radio', { name: 'Paris' })).toBeVisible()
    await scan(student, 'question as student', found)
    await student.getByRole('radio', { name: 'Paris' }).check()
    await student.getByRole('button', { name: text.room.quiz.confirm }).click()
    await host.getByRole('button', { name: text.room.quiz.revealSolution }).click()
    await expect(student.getByText(text.room.quiz.result.correct).first()).toBeVisible()
    await scan(student, 'solution as student', found)
    await scan(host, 'solution as host', found)
    await host.getByRole('button', { name: text.room.quiz.nextQuestion }).click()
    await expect(student.locator('textarea:visible')).toBeVisible()
    await scan(student, 'open question', found)
    await host.getByRole('button', { name: text.room.quiz.revealSolution }).click()
    await host.getByRole('button', { name: text.room.quiz.finish }).click()
    await expect(host.getByText(text.room.quiz.saved)).toBeVisible()
    await scan(host, 'finished as host', found)
    await scan(student, 'finished as student', found)

    await host.goto('/admin/results')
    await host.getByRole('link', { name: quiz.title }).first().click()
    await expect(host.getByRole('heading', { level: 1, name: quiz.title })).toBeVisible()
    await scan(host, 'result', found)

    expect(found).toEqual([])
    await host.context().close()
    await student.context().close()
  })
}
