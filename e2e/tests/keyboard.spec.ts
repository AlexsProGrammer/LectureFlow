import { expect, test, type Locator, type Page } from '@playwright/test'
import { apiLogin, createQuiz, createRoom, de, openRoom, startQuiz } from '../fixtures.js'
import { clearRequestLimits } from '../requestLimits.js'

test.beforeAll(clearRequestLimits)
test.afterAll(clearRequestLimits)

/** Presses Tab until the element has the focus, as somebody without a mouse would. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible()
  for (let i = 0; i < 40; i++) {
    if (await target.evaluate((element) => element === document.activeElement)) return
    await page.keyboard.press('Tab')
  }
  throw new Error(`Not reachable with Tab: ${target}`)
}

test('join, write, vote and answer with the keyboard only', async ({ browser, page: host }) => {
  await apiLogin(host.request)
  const quiz = await createQuiz(host.request)
  const code = await createRoom(host.request, 'Keyboard')
  await openRoom(host, code)
  await host.getByRole('button', { name: de.room.poll.create }).click()
  // The dialog starts in its first field, holds the focus and gives it back.
  const dialog = host.getByRole('dialog')
  await expect(dialog.getByPlaceholder(de.room.poll.questionPlaceholder)).toBeFocused()
  await host.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(host.getByRole('button', { name: de.room.poll.create })).toBeFocused()
  await host.keyboard.press('Enter')
  await dialog.getByPlaceholder(de.room.poll.questionPlaceholder).fill('Break now?')
  await dialog.getByPlaceholder('Option 1').fill('Yes')
  await dialog.getByPlaceholder('Option 2').fill('No')
  await dialog.getByRole('button', { name: de.room.poll.submit }).press('Enter')

  const student = await (await browser.newContext()).newPage()
  await student.goto('/')
  await tabTo(student, student.locator('#code'))
  // A wrong code is said at the field, which keeps the focus.
  await student.keyboard.type('ab')
  await student.keyboard.press('Enter')
  await expect(student.locator('#code')).toBeFocused()
  await expect(student.locator('#code')).toHaveAccessibleDescription(de.lobby.codeInvalid)
  await student.keyboard.press('ControlOrMeta+a')
  // The sixth character joins by itself.
  await student.keyboard.type(code)

  const input = student.getByPlaceholder(de.room.chatwall.placeholder)
  await tabTo(student, input)
  await student.keyboard.type('Typed without a mouse')
  await student.keyboard.press('Enter')
  await expect(host.getByRole('log').getByText('Typed without a mouse')).toBeVisible()

  // Back to the start of the page, where the skip link leads past the header.
  await student.reload()
  await expect(input).toBeVisible()
  await student.keyboard.press('Tab')
  await expect(student.getByRole('link', { name: de.common.skipToContent })).toBeFocused()

  const yes = student.getByRole('button', { name: 'Yes', exact: true })
  await tabTo(student, yes)
  await student.keyboard.press('Enter')
  await expect(student.getByText(de.room.poll.voted)).toBeVisible()

  await startQuiz(host, quiz.title)
  const paris = student.getByRole('radio', { name: 'Paris' })
  await tabTo(student, paris)
  await student.keyboard.press('Space')
  await tabTo(student, student.getByRole('button', { name: de.room.quiz.confirm }))
  await student.keyboard.press('Enter')
  await expect(student.getByText(de.room.quiz.answerSent)).toBeVisible()

  // The arrows move between the tabs.
  const chat = student.getByRole('tab', { name: new RegExp(`^${de.room.tabs.chatwall}`) })
  const quizTab = student.getByRole('tab', { name: new RegExp(`^${de.room.tabs.quiz}`) })
  await quizTab.focus()
  await student.keyboard.press('ArrowLeft')
  await expect(chat).toBeFocused()
  await expect(chat).toHaveAttribute('aria-selected', 'true')

  await student.context().close()
})

test('a quiz does not take somebody away who is typing', async ({ browser, page: host }) => {
  await apiLogin(host.request)
  const quiz = await createQuiz(host.request)
  const code = await createRoom(host.request)
  await openRoom(host, code)

  const student = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
  await openRoom(student, code)
  const input = student.getByPlaceholder(de.room.chatwall.placeholder)
  await input.fill('half a quest')
  await startQuiz(host, quiz.title)

  const goTo = student.getByRole('button', { name: de.room.quiz.goTo })
  await expect(goTo).toBeVisible()
  await expect(input).toHaveValue('half a quest')
  await goTo.click()
  await expect(student.getByRole('radio', { name: 'Paris' })).toBeVisible()

  // What is new in the other tab is counted on it.
  await host.getByPlaceholder(de.room.chatwall.placeholder).fill('Read me')
  await host.getByPlaceholder(de.room.chatwall.placeholder).press('Enter')
  const chat = student.getByRole('tab', { name: new RegExp(`^${de.room.tabs.chatwall}`) })
  await expect(chat).toContainText(de.room.tabs.unread_one.replace('{{count}}', '1'))
  await chat.click()
  await expect(input).toHaveValue('half a quest')
  await expect(chat).not.toContainText(de.room.tabs.unread_one.replace('{{count}}', '1'))

  await student.context().close()
})
