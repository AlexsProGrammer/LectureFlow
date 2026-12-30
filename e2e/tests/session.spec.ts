import { readFileSync } from 'node:fs'
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import pg from 'pg'
import { io, type Socket } from 'socket.io-client'
import { testEnv } from '../../backend/test/testEnv.js'
import { API_URL } from '../urls.js'

// The app starts in German, so labels are read from the translation file.
const de = JSON.parse(
  readFileSync(new URL('../../frontend/src/i18n/locales/de.json', import.meta.url), 'utf8'),
)
const quizText = de.room.quiz

const USERNAME = 'e2e-host'
const PASSWORD = 'e2e-password'

async function createQuiz(request: APIRequestContext) {
  const login = await request.post(`${API_URL}/api/auth/login`, {
    data: { username: USERNAME, password: PASSWORD },
  })
  const headers = { Authorization: `Bearer ${(await login.json()).token}` }
  const quiz = await request.post(`${API_URL}/api/quizzes`, { headers, data: { title: 'E2E quiz' } })
  const { id } = await quiz.json()
  const add = async (data: object) => {
    const res = await request.post(`${API_URL}/api/quizzes/${id}/questions`, { headers, data })
    return (await res.json()).id as string
  }
  const choiceId = await add({
    content: 'Capital of France?',
    options: ['Paris', 'Rome'],
    correct_answer: 'Paris',
  })
  await add({ type: 'open_text', content: 'Why?' })
  return { choiceId }
}

async function joinAsStudent(browser: Browser, code: string, viewport: { width: number; height: number }) {
  const page = await (await browser.newContext({ viewport })).newPage()
  await page.goto('/')
  await page.locator('#code').fill(code)
  await page.getByRole('button', { name: de.lobby.join, exact: true }).click()
  await expect(page.getByPlaceholder(de.room.chatwall.placeholder)).toBeVisible()
  return page
}

/** Extra voters without a browser. */
async function voteWithoutBrowser(code: string, questionId: string, answer: string): Promise<Socket> {
  const socket = io(API_URL, { transports: ['websocket'] })
  await new Promise<void>((resolve) => {
    socket.once('joined', () => resolve())
    socket.emit('join_room', { code })
  })
  socket.emit('submit_answer', { roomCode: code, questionId, answer })
  return socket
}

const openTab = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()

test('a host and two students run a full session', async ({ browser, page: host, request }) => {
  const { choiceId } = await createQuiz(request)

  // Log in, create a room and open it from the dashboard.
  await host.goto('/admin/login')
  await host.locator('#username').fill(USERNAME)
  await host.locator('#password').fill(PASSWORD)
  await host.getByRole('button', { name: de.admin.login.signIn }).click()
  await host.getByRole('button', { name: de.admin.dashboard.createRoom }).click()
  const code = (await host.locator('strong').innerText()).toLowerCase()
  await host.getByRole('link', { name: de.admin.dashboard.joinRoom }).click()
  await expect(host.getByRole('button', { name: de.room.poll.create })).toBeVisible()

  const anna = await joinAsStudent(browser, code, { width: 390, height: 844 })
  const ben = await joinAsStudent(browser, code, { width: 1280, height: 800 })
  await expect(anna.getByRole('button', { name: de.room.poll.create })).toHaveCount(0)

  // Chat
  await anna.getByPlaceholder(de.room.chatwall.placeholder).fill('Is this on the exam?')
  await anna.getByPlaceholder(de.room.chatwall.placeholder).press('Enter')
  await expect(host.getByText('Is this on the exam?')).toBeVisible()
  await expect(ben.getByText('Is this on the exam?')).toBeVisible()

  // Poll
  await host.getByRole('button', { name: de.room.poll.create }).click()
  await host.getByPlaceholder('What do you want to ask?').fill('Break now?')
  await host.getByPlaceholder('Option 1').fill('Yes')
  await host.getByPlaceholder('Option 2').fill('No')
  await host.locator('.fixed').getByRole('button', { name: de.room.poll.submit }).click()
  await anna.getByRole('button', { name: 'Yes' }).click()
  await ben.getByRole('button', { name: 'No' }).click()
  await expect(host.getByText('1 (50%)')).toHaveCount(2)
  await expect(host.getByText('2 votes')).toBeVisible()

  // Multiple-choice question
  for (const page of [host, anna, ben]) await openTab(page, de.room.tabs.quiz)
  await host.getByRole('button', { name: quizText.start }).click()
  await host.getByRole('button', { name: /E2E quiz/ }).click()
  await anna.getByRole('button', { name: 'Paris' }).click()
  await ben.getByRole('button', { name: 'Rome' }).click()
  await expect(anna.getByText(quizText.answerSent)).toBeVisible()

  const voters = await Promise.all(
    Array.from({ length: 4 }, () => voteWithoutBrowser(code, choiceId, 'Paris')),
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

  const client = new pg.Client({ connectionString: testEnv.DATABASE_URL })
  await client.connect()
  const { rows } = await client.query(
    'SELECT aggregated_results FROM quiz_results WHERE room_code = $1',
    [code],
  )
  await client.end()
  expect(rows.map((row) => row.aggregated_results)).toEqual(
    expect.arrayContaining([
      { votes: { Paris: 5, Rome: 1 } },
      { openTextAnswers: ['Because', 'No idea'] },
    ]),
  )
  expect(rows).toHaveLength(2)

  await anna.context().close()
  await ben.context().close()
})
