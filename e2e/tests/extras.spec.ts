/** The teaching extras, one scenario each. */
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { apiLogin, createRoom, de, IMAGE, openRoom, startQuiz } from '../fixtures.js'
import { clearRequestLimits } from '../requestLimits.js'
import { WEB_URL } from '../urls.js'

test.beforeEach(clearRequestLimits)
test.afterAll(clearRequestLimits)

const headers = { Origin: WEB_URL }
// Not the account of the other specs: the chosen features are remembered per account.
const OWNER = 'e2e-super'
const ALL_ON = { chat: true, polls: true, quiz: true, pulse: true }

async function room(host: Page) {
  await apiLogin(host.request, OWNER)
  const code = await createRoom(host.request, 'Extras')
  await openRoom(host, code)
  return code
}

async function student(browser: Browser, code: string) {
  const page = await (await browser.newContext({ viewport: { width: 360, height: 740 }, reducedMotion: 'reduce' })).newPage()
  await page.goto(`/room/${code}`)
  await expect(page.getByRole('main')).toBeVisible()
  return page
}

async function accessible(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(serious.map((v) => `${where}: ${v.id} – ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([])
}

const fitsPhone = async (page: Page) =>
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(360)

async function features(host: Page, on: Partial<typeof ALL_ON>) {
  await host.getByRole('button', { name: de.room.menu.label }).click()
  await host.getByRole('button', { name: de.room.features.menu }).click()
  const dialog = host.getByRole('dialog')
  for (const [name, value] of Object.entries(on)) {
    const box = dialog.getByRole('checkbox', { name: de.room.features[name], exact: true })
    // The box follows the server, so it is not checked at once.
    if ((await box.isChecked()) !== value) await box.click()
    await expect(box).toBeChecked({ checked: value })
  }
  return dialog
}

const closeDialog = async (page: Page) => {
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('the host chooses what a room offers, down to the pulse buttons alone', async ({ browser, page: host }) => {
  const code = await room(host)
  const anna = await student(browser, code)
  await expect(anna.getByRole('tablist')).toBeVisible()
  await fitsPhone(anna)
  await accessible(anna, 'everything on')

  await features(host, { chat: false, polls: false, quiz: false })
  await accessible(host, 'features dialog')
  await expect(anna.getByRole('tablist')).toHaveCount(0)
  await expect(anna.getByPlaceholder(de.room.chatwall.placeholder)).toHaveCount(0)
  await expect(anna.getByRole('button', { name: de.room.pulse.tooFast })).toBeVisible()
  await fitsPhone(anna)
  await accessible(anna, 'pulse only')
  await test.info().attach('pulse-only', { body: await anna.screenshot(), contentType: 'image/png' })
  await closeDialog(host)

  // A new room starts the way the last one was left.
  const next = await createRoom(host.request)
  const ben = await student(browser, next)
  await expect(ben.getByRole('button', { name: de.room.pulse.tooFast })).toBeVisible()
  await expect(ben.getByRole('tablist')).toHaveCount(0)

  await features(host, ALL_ON)
  await closeDialog(host)
  await expect(anna.getByRole('tablist')).toBeVisible()
  for (const page of [anna, ben]) await page.context().close()
})

test('the host sees the mood, but only with enough people', async ({ browser, page: host }) => {
  const code = await room(host)
  const anna = await student(browser, code)
  await expect(host.getByText(de.room.pulse.privacy.replace('{{min}}', '5'))).toBeVisible()
  const others = []
  for (let i = 0; i < 4; i++) others.push(await student(browser, code))

  const press = anna.getByRole('button', { name: de.room.pulse.tooFast })
  await press.click()
  await expect(press).toHaveAttribute('aria-pressed', 'true')
  const bars = host.getByRole('group', { name: de.room.pulse.title })
  // One of five or six people, the host not counted.
  await expect(bars).toContainText(/20\s?%/, { timeout: 10_000 })
  // Students see no numbers.
  await expect(anna.getByText('%')).toHaveCount(0)
  await accessible(host, 'pulse bars')

  await bars.getByRole('button', { name: de.room.pulse.reset }).click()
  await expect(press).toHaveAttribute('aria-pressed', 'false')
  await expect(bars).not.toContainText(/20\s?%/)
  for (const page of [anna, ...others]) await page.context().close()
})

test('a question waits for approval, then collects votes', async ({ browser, page: host }) => {
  const code = await room(host)
  const [anna, ben] = [await student(browser, code), await student(browser, code)]
  await host.getByRole('button', { name: de.room.chatwall.approval }).click()
  await expect(anna.getByText(de.room.chatwall.approvalNotice)).toBeVisible()

  const ask = async (text: string) => {
    await anna.getByPlaceholder(de.room.chatwall.placeholder).fill(text)
    await anna.getByPlaceholder(de.room.chatwall.placeholder).press('Enter')
    await expect(anna.getByRole('log').getByText(text)).toBeVisible()
  }
  await ask('First question?')
  await ask('Second question?')
  await expect(anna.getByText(de.room.chatwall.waiting)).toHaveCount(2)
  await expect(ben.getByRole('log').getByText('First question?')).toHaveCount(0)
  await accessible(anna, 'waiting question')
  await accessible(host, 'approval as host')

  await host.getByRole('button', { name: de.room.chatwall.approveAll_other.replace('{{count}}', '2') }).click()
  await expect(ben.getByRole('log').getByText('First question?')).toBeVisible()
  await expect(anna.getByText(de.room.chatwall.waiting)).toHaveCount(0)

  // The order of "popular" moves only when asked for.
  const sort = ben.getByLabel(de.room.chatwall.sort)
  await sort.selectOption('popular')
  const second = ben.getByRole('log').locator('div.rounded-lg').filter({ hasText: 'Second question?' })
  await second.getByRole('button', { name: de.room.chatwall.upvote }).click()
  await expect(second.getByRole('button', { name: de.room.chatwall.upvote })).toHaveAttribute('aria-pressed', 'true')
  const texts = ben.getByRole('log').getByText(/question\?$/)
  await expect(texts).toHaveText(['First question?', 'Second question?'])
  await ben.getByRole('button', { name: de.room.chatwall.refreshOrder }).click()
  await expect(texts).toHaveText(['Second question?', 'First question?'])
  await fitsPhone(ben)
  await accessible(ben, 'sorted chat')
  for (const page of [anna, ben]) await page.context().close()
})

async function createQuiz(host: Page, questions: object[], tags: string[] = []) {
  const title = `Extras ${Date.now()}`
  const quiz = await host.request.post(`${WEB_URL}/api/quizzes`, { headers, data: { title, tags, questions } })
  expect(quiz.status()).toBe(201)
  return title
}

test('true or false, numbers, scales and word clouds', async ({ browser, page: host }) => {
  const code = await room(host)
  const title = await createQuiz(host, [
    {
      type: 'true_false',
      content: 'Is water wet?',
      options: [{ id: 't', text: 'Wahr' }, { id: 'f', text: 'Falsch' }],
      correctOptionIds: ['t'],
    },
    { type: 'numeric', content: 'Pi?', options: [], correctOptionIds: [], numeric: { value: 3.14, tolerance: 0.01 } },
    { type: 'scale', content: 'How sure?', options: [], correctOptionIds: [], scale: { max: 10, minLabel: 'not at all', maxLabel: 'very' } },
    { type: 'word_cloud', content: 'Describe it.', options: [], correctOptionIds: [] },
  ])
  const anna = await student(browser, code)
  await startQuiz(host, title)
  const confirm = () => anna.getByRole('button', { name: de.room.quiz.confirm }).click()
  const send = () => anna.getByRole('button', { name: de.room.quiz.submitAnswer }).click()
  const reveal = () => host.getByRole('button', { name: de.room.quiz.revealSolution }).click()
  const next = () => host.getByRole('button', { name: de.room.quiz.nextQuestion }).click()

  await anna.getByRole('radio', { name: 'Wahr' }).check()
  await confirm()
  await reveal()
  await next()

  const number = anna.getByRole('textbox', { name: de.room.quiz.yourAnswer })
  await number.fill('pi')
  await expect(anna.getByText(de.room.quiz.numberInvalid)).toBeVisible()
  await accessible(anna, 'number')
  await number.fill('3,14')
  await send()
  await reveal()
  await expect(anna.getByText(de.room.quiz.result.correct).first()).toBeVisible()
  await expect(host.getByText(de.room.quiz.median.replace('{{value}}', '3,14'))).toBeVisible()
  await accessible(host, 'number results')
  await next()

  await anna.getByRole('radio', { name: '7' }).check({ force: true })
  await fitsPhone(anna)
  await accessible(anna, 'scale')
  await confirm()
  await reveal()
  await expect(host.getByText(de.room.quiz.average.replace('{{value}}', '7'))).toBeVisible()
  await next()

  await anna.getByRole('textbox', { name: de.room.quiz.word.replace('{{number}}', '1') }).fill('Fast')
  await anna.getByRole('textbox', { name: de.room.quiz.word.replace('{{number}}', '2') }).fill('fast')
  await accessible(anna, 'words')
  await send()
  await expect(host.getByRole('list', { name: de.room.quiz.words })).toContainText(/fast/i)
  await host.getByRole('button', { name: de.room.quiz.asList }).click()
  await accessible(host, 'word cloud')
  await reveal()
  await host.getByRole('button', { name: de.room.quiz.finish }).click()
  await expect(host.getByText(de.room.quiz.saved)).toBeVisible()

  await host.goto('/admin/results')
  await host.getByRole('link', { name: title }).first().click()
  await expect(host.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await expect(host.getByText(de.room.quiz.median.replace('{{value}}', '3,14'))).toBeVisible()
  await accessible(host, 'results of the new types')
  await anna.context().close()
})

test('one question of a tagged quiz, and one made up on the spot', async ({ browser, page: host }) => {
  const code = await room(host)
  const tag = `tag${Date.now()}`
  const title = await createQuiz(
    host,
    [
      { type: 'open_text', content: 'The first one?', options: [], correctOptionIds: [] },
      { type: 'open_text', content: 'The second one?', options: [], correctOptionIds: [] },
    ],
    [tag],
  )
  const anna = await student(browser, code)

  await host.getByRole('button', { name: de.room.quiz.start }).click()
  const dialog = host.getByRole('dialog')
  await dialog.getByRole('button', { name: tag, exact: true }).click()
  await accessible(host, 'quiz choice with tags')
  await expect(dialog.getByRole('button', { name: title })).toBeVisible()
  await dialog.getByRole('button', { name: de.room.quiz.singleQuestion }).click()
  await dialog.getByRole('button', { name: /The second one/ }).click()
  await expect(anna.getByText('The second one?')).toBeVisible()
  await host.getByRole('button', { name: de.room.quiz.endQuiz }).click()
  await host.getByRole('alertdialog').getByRole('button', { name: de.room.quiz.endQuiz }).click()

  await host.getByRole('button', { name: de.room.quiz.start }).click()
  await host.getByRole('button', { name: de.room.quiz.adhoc.button }).click()
  await dialog.locator('select').first().selectOption('open_text')
  await dialog.locator('input[type=file]').setInputFiles({ name: 'board.png', mimeType: 'image/png', buffer: IMAGE })
  await expect(dialog.locator('img[src^="/uploads/"]')).toBeVisible()
  await accessible(host, 'spontaneous question')
  await dialog.getByRole('button', { name: de.room.quiz.adhoc.ask }).click()
  await expect(anna.getByText(de.room.quiz.adhoc.content)).toBeVisible()
  await expect(anna.locator('img[src^="/uploads/"]')).toBeVisible()
  await fitsPhone(anna)
  await anna.context().close()
})
