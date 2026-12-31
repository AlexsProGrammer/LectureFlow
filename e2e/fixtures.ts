/** What several specs need. */
import { readFileSync } from 'node:fs'
import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { PASSWORD, USERNAME, WEB_URL } from './urls.js'

const locale = (language: string) =>
  JSON.parse(readFileSync(new URL(`../frontend/src/i18n/locales/${language}.json`, import.meta.url), 'utf8'))

export const de = locale('de')
export const en = locale('en')

// Through the web server, so that the login cookie counts for the pages too.
const headers = { Origin: WEB_URL }

/** A 1x1 PNG. */
export const IMAGE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

/** Pass `page.request` to log the page in along the way. */
export async function apiLogin(request: APIRequestContext, username = USERNAME) {
  const login = await request.post(`${WEB_URL}/api/auth/login`, { headers, data: { username, password: PASSWORD } })
  expect(login.status()).toBe(200)
}

export async function createRoom(request: APIRequestContext, name = ''): Promise<string> {
  const created = await request.post(`${WEB_URL}/api/rooms`, { headers, data: { name } })
  expect(created.status()).toBe(201)
  return (await created.json()).code
}

export async function createQuiz(request: APIRequestContext) {
  const upload = await request.post(`${WEB_URL}/api/media`, {
    headers,
    multipart: { file: { name: 'pixel.png', mimeType: 'image/png', buffer: IMAGE } },
  })
  expect(upload.status()).toBe(201)
  const title = `Layout ${Date.now()} with a rather long title that has to wrap on a phone`
  const options = (...texts: string[]) => texts.map((text, i) => ({ id: `o${i}`, text }))
  const quiz = await request.post(`${WEB_URL}/api/quizzes`, {
    headers,
    data: {
      title,
      questions: [
        {
          type: 'single_choice',
          content: 'What does this print?\n\n```java\nSystem.out.println("a line that is much too long for the screen of a small phone");\n```',
          options: options('Paris', 'Averylongwordwithoutanyspaces_that_cannot_wrap_by_itself_at_all'),
          correctOptionIds: ['o0'],
          mediaId: (await upload.json()).id,
          timeLimitSeconds: 600,
          explanation: 'Because.',
        },
        { type: 'open_text', content: 'Why?', options: [], correctOptionIds: [] },
      ],
    },
  })
  expect(quiz.status()).toBe(201)
  return { id: (await quiz.json()).id as string, title }
}

/** Waits until the room is joined. */
export async function openRoom(page: Page, code: string) {
  await page.goto(`/room/${code}`)
  await expect(page.locator('textarea').first()).toBeVisible()
}

export async function startQuiz(host: Page, title: string) {
  const split = (await host.getByRole('tablist').count()) === 0
  if (!split) await host.getByRole('tab', { name: new RegExp(`^${de.room.tabs.quiz}`) }).click()
  await host.getByRole('button', { name: de.room.quiz.start }).click()
  await host.getByRole('dialog').getByRole('button', { name: title }).click()
}
