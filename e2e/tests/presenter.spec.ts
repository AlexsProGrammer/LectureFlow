import { expect, test, type Browser, type Page } from '@playwright/test'
import jsqr from 'jsqr'
import { PNG } from 'pngjs'
import { apiLogin, createRoom, de, IMAGE, openRoom, startQuiz } from '../fixtures.js'
import { clearRequestLimits } from '../requestLimits.js'
import { WEB_URL } from '../urls.js'

test.beforeAll(clearRequestLimits)
test.afterAll(clearRequestLimits)

const headers = { Origin: WEB_URL }
const OLD_PROJECTOR = { width: 1024, height: 768 }
const SIZES = [OLD_PROJECTOR, { width: 1920, height: 1080 }, { width: 3840, height: 2160 }]

/** Text of exactly the longest allowed length. */
const long = (length: number, word: string) => `${word} `.repeat(length).slice(0, length - 1).trim() + '.'

async function createQuiz(host: Page, questions: object[]) {
  const title = `Projector ${Date.now()}`
  const quiz = await host.request.post(`${WEB_URL}/api/quizzes`, { headers, data: { title, questions } })
  expect(quiz.status()).toBe(201)
  return title
}

async function uploadImage(host: Page) {
  const upload = await host.request.post(`${WEB_URL}/api/media`, {
    headers,
    multipart: { file: { name: 'pixel.png', mimeType: 'image/png', buffer: IMAGE } },
  })
  expect(upload.status()).toBe(201)
  return (await upload.json()).id as string
}

/** The projector, opened from the control view as a host would. */
async function openPresenter(host: Page) {
  const opened = host.context().waitForEvent('page')
  await host.getByRole('link', { name: de.present.open }).click()
  const screen = await opened
  await screen.setViewportSize(OLD_PROJECTOR)
  await expect(screen.locator('main[data-view]')).toBeVisible()
  return screen
}

const view = (screen: Page) => screen.locator('main[data-view]')
const show = (host: Page, name: keyof typeof de.present.views) =>
  host.getByRole('group', { name: de.present.shows }).getByRole('button', { name: de.present.views[name], exact: true }).click()

/** Nothing scrolls and nothing that carries text ends outside the window. */
async function nothingCutOff(screen: Page, where: string) {
  for (const size of SIZES) {
    await screen.setViewportSize(size)
    const name = `${where}-${size.width}x${size.height}`
    await expect
      .poll(
        () =>
          screen.evaluate(() => {
            const cut: string[] = []
            for (const box of Array.from(document.querySelectorAll('[data-fit]'))) {
              const outer = box.parentElement!
              if (box.scrollHeight > outer.clientHeight || box.scrollWidth > box.clientWidth) cut.push('content')
            }
            for (const element of Array.from(document.querySelectorAll('.presenter :is(li, p, img, svg, pre, footer)'))) {
              const rect = element.getBoundingClientRect()
              if (rect.right > window.innerWidth + 1 || rect.bottom > window.innerHeight + 1 || rect.left < -1 || rect.top < -1) {
                cut.push(element.tagName)
              }
            }
            return cut
          }),
        { message: name },
      )
      .toEqual([])
    await test.info().attach(name, { body: await screen.screenshot({ path: test.info().outputPath(`${name}.png`) }), contentType: 'image/png' })
  }
  await screen.setViewportSize(OLD_PROJECTOR)
}

/** What a camera would read off the wall. */
async function readQr(screen: Page) {
  const image = PNG.sync.read(await screen.getByRole('img', { name: de.share.qr }).screenshot())
  return jsqr(new Uint8ClampedArray(image.data), image.width, image.height)?.data
}

async function student(browser: Browser, code: string) {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  await openRoom(page, code)
  return page
}

test('a host, a projector and two students run a quiz', async ({ browser, page: host }) => {
  await apiLogin(host.request)
  const title = await createQuiz(host, [
    {
      type: 'single_choice',
      content: 'What does this print?\n\n```java\nSystem.out.println("Paris");\n```',
      options: [{ id: 'a', text: 'Paris' }, { id: 'b', text: 'Rome' }],
      correctOptionIds: ['a'],
      mediaId: await uploadImage(host),
      timeLimitSeconds: 600,
    },
    { type: 'open_text', content: 'Why?', options: [], correctOptionIds: [] },
  ])
  const code = await createRoom(host.request, 'Projector')
  await openRoom(host, code)
  await expect(host.getByText(de.present.notConnected)).toBeVisible()
  const screen = await openPresenter(host)
  await expect(host.getByText(de.present.connected)).toBeVisible()

  // Joining: the QR code holds the address of the room and nothing else.
  await expect(view(screen)).toHaveAttribute('data-view', 'join')
  await expect(screen.getByText(`${code.slice(0, 3)} ${code.slice(3)}`.toUpperCase()).first()).toBeVisible()
  expect(await readQr(screen)).toBe(`${WEB_URL}/room/${code}`)
  await nothingCutOff(screen, 'join')

  const [anna, ben] = [await student(browser, code), await student(browser, code)]
  await expect(screen.getByText(de.room.participants_other.replace('{{count}}', '2'))).toBeVisible()
  // Presenter dock exposes host controls and a Back to room link.
  await expect(screen.getByRole('link', { name: de.present.backToRoom })).toBeVisible()
  await screen.getByRole('button', { name: de.present.hideControls }).click()
  await expect(screen.getByRole('button', { name: de.present.showControls })).toBeVisible()
  await screen.getByRole('button', { name: de.present.showControls }).click()

  // Starting a poll takes the projector there.
  await host.getByRole('button', { name: de.room.poll.create }).click()
  const dialog = host.getByRole('dialog')
  await dialog.getByPlaceholder(de.room.poll.questionPlaceholder).fill('Break now?')
  await dialog.getByPlaceholder('Option 1').fill('Yes')
  await dialog.getByPlaceholder('Option 2').fill('No')
  await dialog.getByRole('button', { name: de.room.poll.submit }).click()
  await expect(view(screen)).toHaveAttribute('data-view', 'poll')
  // Starting a quiz takes the projector there.
  await startQuiz(host, title)
  await expect(view(screen)).toHaveAttribute('data-view', 'quiz')
  await expect(screen.getByRole('timer')).toContainText(/(10:00|9:\d\d)/)
  await expect(screen.locator('img[src^="/uploads/"]')).toBeVisible()
  await expect(screen.locator('pre')).toContainText('System.out.println')
  await anna.getByRole('radio', { name: 'Paris' }).check()
  await anna.getByRole('button', { name: de.room.quiz.confirm }).click()
  await ben.getByRole('radio', { name: 'Rome' }).check()
  await ben.getByRole('button', { name: de.room.quiz.confirm }).click()
  await expect(screen.getByText(de.present.answered_other.replace('{{count}}', '2'))).toBeVisible()
  // Neither solution nor numbers yet.
  await expect(screen.getByText(de.room.quiz.result.correct)).toHaveCount(0)
  await expect(screen.getByText('(50 %)')).toHaveCount(0)
  await screen.reload()
  await expect(view(screen)).toHaveAttribute('data-view', 'quiz')
  await expect(screen.getByText(de.room.quiz.result.correct)).toHaveCount(0)

  // The right arrow reveals, B blanks and brings it back.
  await host.locator('body').click({ position: { x: 1, y: 1 } })
  await host.keyboard.press('ArrowRight')
  await expect(screen.getByRole('listitem').filter({ hasText: 'Paris' })).toContainText(de.room.quiz.result.correct)
  await expect(screen.getByText('1 (50 %)')).toHaveCount(2)
  await nothingCutOff(screen, 'quiz-revealed')
  await host.keyboard.press('b')
  await expect(view(screen)).toHaveAttribute('data-view', 'blank')
  await expect(screen.getByRole('contentinfo')).toContainText(`${code.slice(0, 3)} ${code.slice(3)}`.toUpperCase())
  await host.keyboard.press('b')
  await expect(view(screen)).toHaveAttribute('data-view', 'quiz')
  // Typing is not a command.
  await host.getByPlaceholder(de.room.chatwall.placeholder).pressSequentially('b b')
  await expect(view(screen)).toHaveAttribute('data-view', 'quiz')

  // Open answers appear only once the host releases them.
  await host.getByRole('button', { name: de.room.quiz.nextQuestion }).click()
  await anna.getByPlaceholder(de.room.quiz.openTextPlaceholder).fill('Because of the Seine')
  await anna.getByRole('button', { name: de.room.quiz.submitAnswer }).click()
  await expect(screen.getByText(de.present.answered_one.replace('{{count}}', '1'))).toBeVisible()
  await expect(screen.getByText('Because of the Seine')).toHaveCount(0)
  await host.getByRole('button', { name: de.present.showAnswer.replace('{{answer}}', 'Because of the Seine') }).click()
  await expect(screen.getByText('Because of the Seine')).toBeVisible()

  // A chat question, and every view again after a reload.
  await anna.getByRole('tab', { name: new RegExp(`^${de.room.tabs.chatwall}`) }).click()
  await anna.getByPlaceholder(de.room.chatwall.placeholder).fill('Is this on the exam?')
  await anna.getByPlaceholder(de.room.chatwall.placeholder).press('Enter')
  await host.getByRole('button', { name: de.room.chatwall.actions }).first().click()
  await host.getByRole('button', { name: de.present.show, exact: true }).last().click()
  await expect(view(screen)).toHaveAttribute('data-view', 'chat')
  await expect(screen.getByText('Is this on the exam?')).toBeVisible()

  // New questions can stand beside the other views.
  await host.getByRole('button', { name: de.present.options }).click()
  // The box follows the server, so it is not checked at once.
  await host.getByRole('checkbox', { name: de.present.showChat }).click()
  await expect(host.getByRole('checkbox', { name: de.present.showChat })).toBeChecked()
  await show(host, 'poll')
  await expect(screen.getByRole('listitem').filter({ hasText: 'Is this on the exam?' })).toBeVisible()
  await nothingCutOff(screen, 'poll-with-chat')
  // And the control view works from a phone.
  await host.setViewportSize({ width: 360, height: 740 })
  await test.info().attach('control-360', { body: await host.screenshot({ path: test.info().outputPath('control-360.png') }), contentType: 'image/png' })
  expect(await host.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(360)
  await host.getByRole('button', { name: de.share.button }).click()
  await test.info().attach('share-360', { body: await host.screenshot({ path: test.info().outputPath('share-360.png') }), contentType: 'image/png' })
  await host.getByRole('button', { name: de.common.close }).click()
  await host.getByRole('button', { name: de.present.options }).click()

  for (const name of ['join', 'quiz', 'poll', 'chat', 'blank'] as const) {
    await show(host, name)
    await expect(view(screen)).toHaveAttribute('data-view', name)
    await screen.reload()
    await expect(view(screen)).toHaveAttribute('data-view', name)
  }

  await screen.close()
  for (const page of [anna, ben]) await page.context().close()
})

test('the longest question fits on every projector', async ({ page: host }) => {
  await apiLogin(host.request)
  const title = await createQuiz(host, [
    {
      type: 'multiple_choice',
      content: long(5000, 'question'),
      options: Array.from({ length: 10 }, (_, i) => ({ id: `o${i}`, text: `${i} ${long(498, 'option')}` })),
      correctOptionIds: ['o1', 'o2'],
      mediaId: await uploadImage(host),
      timeLimitSeconds: 600,
    },
  ])
  const code = await createRoom(host.request)
  await openRoom(host, code)
  const screen = await openPresenter(host)
  await startQuiz(host, title)
  await expect(screen.getByRole('listitem')).toHaveCount(10)
  await nothingCutOff(screen, 'longest')
  await host.getByRole('button', { name: de.room.quiz.revealSolution }).click()
  await expect(screen.getByText(de.room.quiz.result.correct)).toHaveCount(2)
  await nothingCutOff(screen, 'longest-revealed')
  await screen.close()
})

test('joining: links, a wrong code and recent rooms', async ({ browser, page: host }) => {
  await apiLogin(host.request)
  const code = await createRoom(host.request, 'Recent one')
  const page = await (await browser.newContext()).newPage()

  // A wrong code is explained where it can be corrected.
  await page.goto('/room/zzzzzz')
  await expect(page).toHaveURL(`${WEB_URL}/`)
  await expect(page.locator('#code')).toHaveValue('ZZZZZZ')
  await expect(page.locator('#code')).toHaveAccessibleDescription(de.lobby.unknownCode)

  // A pasted link joins at once, and so does the short address.
  await page.locator('#code').fill(`${WEB_URL}/room/${code}`)
  await expect(page).toHaveURL(`${WEB_URL}/room/${code}`)
  await page.goto(`/j/${code.slice(0, 3).toUpperCase()}-${code.slice(3)}`)
  await expect(page).toHaveURL(`${WEB_URL}/room/${code}`)
  await expect(page.getByPlaceholder(de.room.chatwall.placeholder)).toBeVisible()

  // A participant gets no projector.
  await page.goto(`/room/${code}/present`)
  await expect(page).toHaveURL(/\/admin\/login/)

  await page.goto('/')
  await expect(page.getByRole('link', { name: /Recent one/ })).toBeVisible()
  await page.getByRole('button', { name: de.lobby.clearRecent }).click()
  await expect(page.getByRole('link', { name: /Recent one/ })).toHaveCount(0)
  await page.context().close()
})
