import { readFileSync } from 'node:fs'
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { io, type Socket } from 'socket.io-client'
import { API_URL, PASSWORD, USERNAME, WEB_URL } from '../urls.js'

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
  const options = (...texts: string[]) => texts.map((text) => ({ id: text.toLowerCase().replaceAll(' ', '-'), text }))
  const title = `E2E quiz ${Date.now()}`
  const quiz = await request.post(`${API_URL}/api/quizzes`, {
    headers,
    data: {
      title,
      questions: [
        {
          type: 'single_choice',
          content: 'Capital of France?',
          options: options('Paris', 'Rome'),
          correctOptionIds: ['paris'],
          mediaId,
          timeLimitSeconds: 600,
        },
        {
          type: 'multiple_choice',
          content: 'Which are planets?',
          options: options('Mars', 'Moon', 'Venus'),
          correctOptionIds: ['mars', 'venus'],
        },
        { type: 'open_text', content: 'Why?', options: [], correctOptionIds: [] },
        { type: 'single_choice', content: 'Liked it?', options: options('Very', 'Not really'), correctOptionIds: [] },
      ],
    },
  })
  expect(quiz.status()).toBe(201)
  const { questions } = await quiz.json()
  return { title, choiceId: questions[0].id as string }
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
  // Typed as it is shown on a wall; a complete code joins by itself.
  await page.locator('#code').fill(`${code.slice(0, 3)}-${code.slice(3)}`.toUpperCase())
  await expect(page.getByPlaceholder(de.room.chatwall.placeholder)).toBeVisible()
  return page
}

/** Extra voters without a browser. */
async function voteWithoutBrowser(code: string, questionId: string, option: string): Promise<Socket> {
  const socket = io(API_URL, { transports: ['websocket'], extraHeaders: { origin: WEB_URL } })
  for (const [event, payload] of [
    ['room:join', { code }],
    ['quiz:answer', { questionId, optionIds: [option] }],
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

const confirmWith = (page: Page, name: string) =>
  page.getByRole('alertdialog').getByRole('button', { name, exact: true }).click()

test('a host and two students run a full session', async ({ browser, page: dashboard, request }) => {
  const { title, choiceId } = await createQuiz(request)

  watchPolicy(dashboard)

  // Log in and create a room: two clicks to the QR code.
  await dashboard.goto('/admin/login')
  await dashboard.locator('#username').fill(USERNAME)
  await dashboard.locator('#password').fill(PASSWORD)
  await dashboard.getByRole('button', { name: de.admin.login.signIn }).click()
  await dashboard.getByRole('button', { name: de.admin.dashboard.createRoom }).click()
  await dashboard.getByRole('dialog').getByRole('button', { name: de.create.submit }).click()
  await expect(dashboard.getByRole('img', { name: de.share.qr })).toBeVisible()
  await dashboard.getByRole('button', { name: de.common.close }).click()
  const code = new URL(dashboard.url()).pathname.split('/').pop()!
  const host = dashboard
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
  await hostAction(de.room.chatwall.delete)
  await confirmWith(host, de.common.delete)
  for (const page of [anna, ben]) {
    await expect(page.getByText(markup)).toHaveCount(0)
    await expect(page.getByText('I wonder too')).toHaveCount(0)
  }

  // Poll
  await host.getByRole('button', { name: de.room.poll.create }).click()
  await host.getByPlaceholder(de.room.poll.questionPlaceholder).fill('Break now?')
  await host.getByPlaceholder('Option 1').fill('Yes')
  await host.getByPlaceholder('Option 2').fill('No')
  await host.getByRole('dialog').getByRole('button', { name: de.room.poll.submit }).click()
  await anna.getByRole('button', { name: 'Yes', exact: true }).click()
  // Without a vote of his own, Ben sees no numbers yet.
  await expect(ben.getByText('(100 %)')).toHaveCount(0)
  await ben.getByRole('button', { name: 'No', exact: true }).click()
  await expect(host.getByText('1 (50 %)')).toHaveCount(2)
  await expect(host.getByText(de.room.poll.votes_other.replace('{{count}}', '2'))).toBeVisible()

  // The quiz. A reload brings back the current question for everyone.
  // The wide host sees chat and quiz side by side, without tabs.
  await expect(host.getByRole('tablist')).toHaveCount(0)
  await host.getByRole('button', { name: quizText.start }).click()
  await host.getByRole('button', { name: title }).click()
  // The quiz takes the students there by itself.
  for (const page of [anna, ben]) {
    await expect(page.getByRole('tab', { name: new RegExp(`^${de.room.tabs.quiz}`) })).toHaveAttribute('aria-selected', 'true')
  }
  // The verdict below the options, not the tag on a single option.
  const verdict = (page: Page, name: string) => page.getByRole('paragraph').filter({ hasText: new RegExp(`^${name}$`) })
  const next = () => host.getByRole('button', { name: quizText.nextQuestion }).click()
  const reveal = () => host.getByRole('button', { name: quizText.revealSolution }).click()
  const answeredOf = (answered: number, participants: number) =>
    quizText.answeredOf.replace('{{answered}}', `${answered}`).replace('{{participants}}', `${participants}`)

  // One correct answer, with image and timer. The uploaded image loads through the proxy.
  await expect
    .poll(() => anna.locator('img[src^="/uploads/"]').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1)
  await expect(anna.getByRole('timer')).toContainText(/(10:00|9:\d\d)/)
  await anna.getByRole('radio', { name: 'Paris' }).check()
  // Choosing alone does not count.
  await expect(anna.getByText(quizText.answerSent)).toHaveCount(0)
  await anna.getByRole('button', { name: quizText.confirm }).click()
  await ben.getByRole('radio', { name: 'Rome' }).check()
  await ben.getByRole('button', { name: quizText.confirm }).click()
  await expect(anna.getByText(quizText.answerSent)).toBeVisible()
  const voters = await Promise.all(Array.from({ length: 4 }, () => voteWithoutBrowser(code, choiceId, 'paris')))
  await expect(host.getByText('5 (83 %)')).toBeVisible()
  await expect(host.getByText('1 (17 %)')).toBeVisible()
  await expect(host.getByText(answeredOf(6, 6))).toBeVisible()
  voters.forEach((socket) => socket.disconnect())
  await reveal()
  await expect(verdict(anna, quizText.result.correct)).toBeVisible()
  await expect(verdict(ben, quizText.result.incorrect)).toBeVisible()

  // Several correct answers: only the exact selection counts.
  await next()
  await expect(anna.getByText(quizText.several)).toBeVisible()
  await anna.getByRole('checkbox', { name: 'Mars' }).check()
  await anna.getByRole('checkbox', { name: 'Venus' }).check()
  await anna.getByRole('button', { name: quizText.submitAnswer }).click()
  await ben.getByRole('checkbox', { name: 'Mars' }).check()
  await ben.getByRole('button', { name: quizText.submitAnswer }).click()
  await expect(ben.getByText(quizText.answerSent)).toBeVisible()
  for (const page of [host, anna, ben]) await page.reload()
  await expect(anna.getByRole('checkbox', { name: 'Venus' })).toBeChecked()
  await expect(anna.getByRole('checkbox', { name: 'Venus' })).toBeDisabled()
  await expect(host.getByText('2 (100 %)')).toBeVisible()
  await reveal()
  await expect(verdict(anna, quizText.result.incorrect)).toHaveCount(0)
  await expect(verdict(ben, quizText.result.incorrect)).toBeVisible()
  await expect(ben.getByText(quizText.missed)).toBeVisible()

  // Open text
  await next()
  const submit = anna.getByRole('button', { name: quizText.submitAnswer })
  await expect(submit).toBeDisabled()
  await anna.getByPlaceholder(quizText.openTextPlaceholder).pressSequentially('Because')
  await submit.click()
  await expect(anna.getByText(quizText.answerSent)).toBeVisible()
  await expect(host.getByText('Because', { exact: true })).toBeVisible()
  await ben.getByPlaceholder(quizText.openTextPlaceholder).fill('No idea')
  await ben.getByRole('button', { name: quizText.submitAnswer }).click()
  await expect(host.getByText('No idea', { exact: true })).toBeVisible()
  await reveal()
  await expect(verdict(anna, quizText.result.correct)).toHaveCount(0)

  // Survey
  await next()
  await anna.getByRole('radio', { name: 'Very' }).check()
  await anna.getByRole('button', { name: quizText.confirm }).click()
  await expect(anna.getByText(quizText.answerSent)).toBeVisible()
  await reveal()
  await expect(verdict(ben, quizText.result.noAnswer)).toBeVisible()
  await expect(verdict(anna, quizText.result.correct)).toHaveCount(0)

  // Finish: everyone gets a summary, and the results are stored.
  await host.getByRole('button', { name: quizText.finish }).click()
  const score = (correct: number) => quizText.score_other.replace('{{correct}}', `${correct}`).replace('{{count}}', '2')
  await expect(anna.getByText(score(2))).toBeVisible()
  await expect(ben.getByText(score(0))).toBeVisible()
  await expect(host.getByText(quizText.saved)).toBeVisible()

  const opened = host.waitForEvent('popup')
  await host.getByRole('link', { name: quizText.viewResults }).click()
  const results = await opened
  watchPolicy(results)
  const question = (number: number) => results.getByRole('region', { name: quizText.questionNumber.replace('{{number}}', `${number}`) })
  await expect(question(1).getByText('5 (83 %)')).toBeVisible()
  await expect(question(2).getByText(de.admin.results.correctShare.replace('{{percent}}', '50 %'))).toBeVisible()
  await expect(question(3).getByText('No idea', { exact: true })).toBeVisible()
  await expect(question(4).getByText('1 (100 %)')).toBeVisible()

  const download = results.waitForEvent('download')
  await results.getByRole('link', { name: de.admin.results.export }).click()
  const csv = readFileSync(await (await download).path(), 'utf8')
  expect(csv.trim().split('\r\n').slice(1)).toEqual([
    '1;Capital of France?;single_choice;Paris;1;5;6;83',
    '1;Capital of France?;single_choice;Rome;0;1;6;17',
    '2;Which are planets?;multiple_choice;Mars;1;2;2;100',
    '2;Which are planets?;multiple_choice;Moon;0;0;2;0',
    '2;Which are planets?;multiple_choice;Venus;1;1;2;50',
    '3;Why?;open_text;Because;;1;2;50',
    '3;Why?;open_text;No idea;;1;2;50',
    '4;Liked it?;single_choice;Very;;1;1;100',
    '4;Liked it?;single_choice;Not really;;0;1;0',
  ])

  await host.getByRole('button', { name: quizText.endQuiz }).click()
  await confirmWith(host, quizText.endQuiz)
  await expect(anna.getByText(quizText.waiting)).toBeVisible()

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
