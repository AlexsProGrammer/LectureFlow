import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import pg from 'pg'
import { io, type Socket } from 'socket.io-client'
import { testEnv } from '../../backend/test/testEnv.js'
import { API_URL, EXTERNAL_URL, PASSWORD, USERNAME, WEB_URL } from '../urls.js'

// The app starts in German, so labels are read from the translation file.
const de = JSON.parse(
  readFileSync(new URL('../../frontend/src/i18n/locales/de.json', import.meta.url), 'utf8'),
)
const quizText = de.room.quiz

// A 1x1 PNG.
const IMAGE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

/** Postgres is not reachable from outside a deployment, so it is asked through Compose. */
async function savedResults(code: string): Promise<unknown[]> {
  if (!/^[a-z0-9_-]{6}$/.test(code)) throw new Error('unexpected room code')
  const sql = `SELECT aggregated_results FROM quiz_results WHERE room_code = '${code}'`
  if (EXTERNAL_URL) {
    const psql = 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tA'
    const output = execFileSync('docker', ['compose', 'exec', '-T', 'postgres', 'sh', '-c', psql], {
      input: sql,
      encoding: 'utf8',
      cwd: new URL('../..', import.meta.url),
    })
    return output.trim().split('\n').map((line) => JSON.parse(line))
  }
  const client = new pg.Client({ connectionString: testEnv.DATABASE_URL })
  await client.connect()
  const { rows } = await client.query(sql)
  await client.end()
  return rows.map((row) => row.aggregated_results)
}

async function createQuiz(request: APIRequestContext) {
  // The API requests act like our own page: the cookie is kept, the Origin is added.
  const headers = { Origin: WEB_URL }
  const login = await request.post(`${API_URL}/api/auth/login`, {
    headers,
    data: { username: USERNAME, password: PASSWORD },
  })
  expect(login.status()).toBe(200)
  // The server reads exactly one file.
  const upload = await request.post(`${API_URL}/api/media`, {
    headers,
    multipart: { file: { name: 'pixel.png', mimeType: 'image/png', buffer: IMAGE } },
  })
  expect(upload.status()).toBe(201)
  const { id: mediaId } = await upload.json()
  const options = [
    { id: 'paris', text: 'Paris' },
    { id: 'rome', text: 'Rome' },
  ]
  const quiz = await request.post(`${API_URL}/api/quizzes`, {
    headers,
    data: {
      title: 'E2E quiz',
      questions: [
        { type: 'single_choice', content: 'Capital of France?', options, correctOptionIds: ['paris'], mediaId },
        { type: 'open_text', content: 'Why?', options: [], correctOptionIds: [] },
      ],
    },
  })
  expect(quiz.status()).toBe(201)
  const { questions } = await quiz.json()
  return { choiceId: questions[0].id as string }
}

const violations: string[] = []
function watchPolicy(page: Page) {
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) violations.push(message.text())
  })
}

async function joinAsStudent(browser: Browser, code: string, viewport: { width: number; height: number }) {
  const page = await (await browser.newContext({ viewport })).newPage()
  watchPolicy(page)
  await page.goto('/')
  await page.locator('#code').fill(code)
  await page.getByRole('button', { name: de.lobby.join, exact: true }).click()
  await expect(page.getByPlaceholder(de.room.chatwall.placeholder)).toBeVisible()
  return page
}

/** Extra voters without a browser. */
async function voteWithoutBrowser(code: string, questionId: string, answer: string): Promise<Socket> {
  const socket = io(API_URL, { transports: ['websocket'], extraHeaders: { origin: WEB_URL } })
  for (const [event, payload] of [
    ['room:join', { code }],
    ['quiz:answer', { questionId, answer }],
  ] as const) {
    const result = await socket.timeout(5000).emitWithAck(event, payload)
    expect(result.ok, event).toBe(true)
  }
  return socket
}

/** Lets a test cut the network of one page, live connection included. */
async function cuttableNetwork(page: Page) {
  let offline = false
  const open = new Set<{ close: () => Promise<void> }>()
  await page.routeWebSocket(/socket\.io/, (socket) => {
    if (offline) return void socket.close()
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      server.send(message)
      // "5" is the last step of switching from polling to this connection.
      if (message === '5') open.add(socket)
    })
  })
  await page.route('**/socket.io/**', (route) => (offline ? route.abort() : route.continue()))
  return {
    async cut() {
      // Before the switch there would be nothing to close.
      await expect.poll(() => open.size).toBeGreaterThan(0)
      offline = true
      await Promise.all([...open].map((socket) => socket.close()))
      open.clear()
    },
    restore() {
      offline = false
    },
  }
}

const openTab = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()

test('a host and two students run a full session', async ({ browser, page: dashboard, request }) => {
  const { choiceId } = await createQuiz(request)

  watchPolicy(dashboard)

  // Log in, create a room and open it from the dashboard.
  await dashboard.goto('/admin/login')
  await dashboard.locator('#username').fill(USERNAME)
  await dashboard.locator('#password').fill(PASSWORD)
  await dashboard.getByRole('button', { name: de.admin.login.signIn }).click()
  await dashboard.getByRole('button', { name: de.admin.dashboard.createRoom }).click()
  const code = (await dashboard.locator('strong').innerText()).toLowerCase()
  // The room opens in a new tab, where the cookie still makes us the host.
  const newTab = dashboard.waitForEvent('popup')
  await dashboard.getByRole('link', { name: de.admin.dashboard.joinRoom }).click()
  const host = await newTab
  watchPolicy(host)
  await expect(host.getByRole('button', { name: de.room.poll.create })).toBeVisible()

  const anna = await joinAsStudent(browser, code, { width: 390, height: 844 })
  const ben = await joinAsStudent(browser, code, { width: 1280, height: 800 })
  await expect(anna.getByRole('button', { name: de.room.poll.create })).toHaveCount(0)

  // Chat
  await anna.getByPlaceholder(de.room.chatwall.placeholder).fill('Is this on the exam?')
  await anna.getByPlaceholder(de.room.chatwall.placeholder).press('Enter')
  await expect(host.getByText('Is this on the exam?')).toBeVisible()
  await expect(ben.getByText('Is this on the exam?')).toBeVisible()

  // Markup stays text, on the phone as everywhere else.
  const markup = '<img src=x onerror=alert(1)>'
  await anna.getByPlaceholder(de.room.chatwall.placeholder).fill(markup)
  await anna.getByPlaceholder(de.room.chatwall.placeholder).press('Enter')
  // The paragraph: the sender's input may still hold the text for a moment.
  for (const page of [anna, ben, host]) {
    await expect(page.getByRole('paragraph').filter({ hasText: markup })).toBeVisible()
  }
  await expect(host.locator('img[src="x"]')).toHaveCount(0)

  // A reply, the host's answer mark, then the host removes the whole thread.
  await ben.getByRole('button', { name: de.room.chatwall.reply }).last().click()
  await ben.getByPlaceholder(de.room.chatwall.replyPlaceholder).fill('I wonder too')
  await ben.getByPlaceholder(de.room.chatwall.replyPlaceholder).press('Enter')
  await expect(anna.getByText('I wonder too')).toBeVisible()
  const hostAction = async (name: string) => {
    // The newest question is last; its own menu comes before those of its replies.
    await host.getByRole('button', { name: de.room.chatwall.actions }).nth(1).click()
    await host.getByRole('button', { name, exact: true }).click()
  }
  await hostAction(de.room.chatwall.markAnswered)
  await anna.getByRole('button', { name: de.room.chatwall.filterOpen }).click()
  await expect(anna.getByText(markup)).toHaveCount(0)
  await anna.getByRole('button', { name: de.room.chatwall.filterAll }).click()
  host.once('dialog', (dialog) => void dialog.accept())
  await hostAction(de.room.chatwall.delete)
  for (const page of [anna, ben]) {
    await expect(page.getByText(markup)).toHaveCount(0)
    await expect(page.getByText('I wonder too')).toHaveCount(0)
  }

  // Poll
  await host.getByRole('button', { name: de.room.poll.create }).click()
  await host.getByPlaceholder(de.room.poll.questionPlaceholder).fill('Break now?')
  await host.getByPlaceholder('Option 1').fill('Yes')
  await host.getByPlaceholder('Option 2').fill('No')
  await host.locator('.fixed').getByRole('button', { name: de.room.poll.submit }).click()
  await anna.getByRole('button', { name: 'Yes', exact: true }).click()
  // Without a vote of his own, Ben sees no numbers yet.
  await expect(ben.getByText('(100%)')).toHaveCount(0)
  await ben.getByRole('button', { name: 'No', exact: true }).click()
  await expect(host.getByText('1 (50%)')).toHaveCount(2)
  await expect(host.getByText(de.room.poll.votes_other.replace('{{count}}', '2'))).toBeVisible()

  // Multiple-choice question
  for (const page of [host, anna, ben]) await openTab(page, de.room.tabs.quiz)
  await host.getByRole('button', { name: quizText.start }).click()
  await host.getByRole('button', { name: /E2E quiz/ }).click()
  // The uploaded image loads through the proxy.
  await expect
    .poll(() => anna.locator('img[src^="/uploads/"]').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1)
  await anna.getByRole('button', { name: 'Paris' }).click()
  await ben.getByRole('button', { name: 'Rome' }).click()
  await expect(anna.getByText(quizText.answerSent)).toBeVisible()

  const voters = await Promise.all(
    Array.from({ length: 4 }, () => voteWithoutBrowser(code, choiceId, 'paris')),
  )
  await expect(host.getByText('5 (83%)')).toBeVisible()
  await expect(host.getByText('1 (17%)')).toBeVisible()
  await expect(host.getByText(`${quizText.totalVotes}: 6`)).toBeVisible()
  voters.forEach((socket) => socket.disconnect())

  await host.getByRole('button', { name: quizText.revealSolution }).click()
  await expect(anna.getByText(quizText.result.correct, { exact: true })).toBeVisible()
  await expect(ben.getByText(quizText.result.incorrect, { exact: true })).toBeVisible()
  await expect(host.getByText(quizText.result.correct, { exact: true })).toBeVisible()

  // Open-text question
  await host.getByRole('button', { name: quizText.nextQuestion }).click()
  const submit = anna.getByRole('button', { name: quizText.submitAnswer })
  await expect(submit).toBeDisabled()
  await anna.getByPlaceholder(quizText.openTextPlaceholder).pressSequentially('Because')
  await submit.click()
  await expect(anna.getByText(quizText.answerSent)).toBeVisible()
  await expect(host.getByText('Because', { exact: true })).toBeVisible()
  await ben.getByPlaceholder(quizText.openTextPlaceholder).fill('No idea')
  await ben.getByRole('button', { name: quizText.submitAnswer }).click()
  await expect(host.getByText('No idea', { exact: true })).toBeVisible()

  await host.getByRole('button', { name: quizText.revealSolution }).click()
  await expect(anna.getByText(quizText.result.correct, { exact: true })).toHaveCount(0)
  await expect(anna.getByText(quizText.result.incorrect, { exact: true })).toHaveCount(0)

  // End the quiz and check the saved results.
  await host.getByRole('button', { name: quizText.endQuiz }).click()
  await expect(anna.getByText(quizText.waiting)).toBeVisible()

  const results = await savedResults(code)
  expect(results).toEqual(
    expect.arrayContaining([
      { votes: { paris: 5, rome: 1 } },
      { openTextAnswers: ['Because', 'No idea'] },
    ]),
  )
  expect(results).toHaveLength(2)

  expect(violations).toEqual([])

  await anna.context().close()
  await ben.context().close()
})

test('a student who was offline misses nothing and keeps what they typed', async ({ browser, page: host, request }) => {
  const headers = { Origin: WEB_URL }
  await request.post(`${API_URL}/api/auth/login`, { headers, data: { username: USERNAME, password: PASSWORD } })
  const created = await request.post(`${API_URL}/api/rooms`, { headers, data: { name: 'Offline' } })
  const { code } = await created.json()

  await host.goto('/admin/login')
  await host.locator('#username').fill(USERNAME)
  await host.locator('#password').fill(PASSWORD)
  await host.getByRole('button', { name: de.admin.login.signIn }).click()
  await expect(host).toHaveURL(/\/admin$/)
  await host.goto(`/room/${code}`)
  await expect(host.getByRole('button', { name: de.room.poll.create })).toBeVisible()

  const page = await (await browser.newContext()).newPage()
  const network = await cuttableNetwork(page)
  await page.goto(`/room/${code}`)
  const input = page.getByPlaceholder(de.room.chatwall.placeholder)
  await input.fill('half a quest')

  await network.cut()
  await expect(page.getByText(de.room.reconnecting)).toBeVisible()
  await host.getByPlaceholder(de.room.chatwall.placeholder).fill('Sent while you were away')
  await host.getByPlaceholder(de.room.chatwall.placeholder).press('Enter')
  const posted = (on: Page) => on.getByRole('paragraph').filter({ hasText: 'Sent while you were away' })
  await expect(posted(host)).toBeVisible()
  await expect(page.getByText('Sent while you were away')).toHaveCount(0)

  network.restore()
  await expect(posted(page)).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText(de.room.reconnecting)).toHaveCount(0)
  await expect(input).toHaveValue('half a quest')

  // A reload keeps the host's rights and the state of the room.
  await host.reload()
  await expect(host.getByRole('button', { name: de.room.poll.create })).toBeVisible()
  await expect(posted(host)).toBeVisible()

  // Closing the room tells everyone.
  const closed = await request.delete(`${API_URL}/api/rooms/${code}`, { headers })
  expect(closed.status()).toBe(204)
  await expect(page.getByRole('heading', { name: de.room.closed })).toBeVisible()
  await page.context().close()
})
