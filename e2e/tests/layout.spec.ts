import { expect, test, type Page } from '@playwright/test'
import { apiLogin, createQuiz, createRoom, de, openRoom } from '../fixtures.js'
import { clearRequestLimits } from '../requestLimits.js'

test.beforeAll(clearRequestLimits)
test.afterAll(clearRequestLimits)

/** Neither the page nor a box in it scrolls sideways; long code may. */
async function fits(page: Page, name: string) {
  await page.waitForLoadState('networkidle')
  const wide = await page.evaluate(() => {
    const found: string[] = []
    const root = document.scrollingElement!
    if (root.scrollWidth > window.innerWidth) found.push(`page: ${root.scrollWidth} px`)
    for (const element of Array.from(document.querySelectorAll('body *'))) {
      if (element.closest('pre, table, .katex-display')) continue
      const overflow = getComputedStyle(element).overflowX
      if ((overflow === 'auto' || overflow === 'scroll') && element.scrollWidth > element.clientWidth + 1) {
        found.push(`${element.tagName}.${element.className}`)
      }
    }
    return found
  })
  expect(wide, name).toEqual([])
  await test.info().attach(name, { body: await page.screenshot({ path: test.info().outputPath(`${name}.png`) }), contentType: 'image/png' })
}

for (const [width, height] of [
  [360, 740],
  [768, 1024],
  [1280, 800],
]) {
  // At 360 px this is also the check that a whole lecture can be hosted from a phone.
  test(`hosting a lecture at ${width} px`, async ({ browser }) => {
    const size = { viewport: { width, height }, hasTouch: width < 1000 }
    const host = await (await browser.newContext(size)).newPage()
    await apiLogin(host.request)
    const quiz = await createQuiz(host.request)
    const code = await createRoom(host.request, 'A lecture with quite a long name for a phone')

    await host.goto('/admin')
    await expect(host.getByRole('heading', { level: 1 })).toBeVisible()
    await fits(host, `dashboard-${width}`)

    if (width < 768) {
      await host.getByRole('button', { name: de.admin.layout.openMenu }).click()
      await fits(host, `menu-${width}`)
    }
    await host.getByRole('link', { name: de.admin.layout.quizzes, exact: true }).click()
    await expect(host.getByRole('heading', { level: 1, name: de.admin.quizzes.title })).toBeVisible()
    await expect(host.getByRole('dialog')).toHaveCount(0)
    await fits(host, `quizzes-${width}`)

    await host.goto(`/admin/quizzes/${quiz.id}/edit`)
    await expect(host.getByRole('button', { name: de.admin.quizEditor.save })).toBeVisible()
    await fits(host, `editor-${width}`)

    await openRoom(host, code)
    const student = await (await browser.newContext(size)).newPage()
    await openRoom(student, code)
    await student.getByPlaceholder(de.room.chatwall.placeholder).fill('Is_this_one_very_long_word_going_to_widen_the_whole_page_or_not_I_wonder?')
    await student.getByPlaceholder(de.room.chatwall.placeholder).press('Enter')

    await host.getByRole('button', { name: de.room.poll.create }).click()
    const dialog = host.getByRole('dialog')
    await dialog.getByPlaceholder(de.room.poll.questionPlaceholder).fill('Break now?')
    await dialog.getByPlaceholder('Option 1').fill('Yes')
    await dialog.getByPlaceholder('Option 2').fill('No')
    await fits(host, `poll-dialog-${width}`)
    await dialog.getByRole('button', { name: de.room.poll.submit }).click()
    await student.getByRole('button', { name: 'Yes', exact: true }).click()
    await fits(host, `room-host-${width}`)
    await fits(student, `room-student-${width}`)

    if (width < 1024) await host.getByRole('tab', { name: new RegExp(`^${de.room.tabs.quiz}`) }).click()
    await host.getByRole('button', { name: de.room.quiz.start }).click()
    await host.getByRole('dialog').getByRole('button', { name: quiz.title }).click()
    await student.getByRole('radio', { name: 'Paris' }).check()
    await student.getByRole('button', { name: de.room.quiz.confirm }).click()
    await fits(student, `question-student-${width}`)
    await host.getByRole('button', { name: de.room.quiz.revealSolution }).click()
    await expect(student.getByText(de.room.quiz.result.correct).first()).toBeVisible()
    await fits(host, `quiz-host-${width}`)
    await fits(student, `quiz-student-${width}`)

    await host.getByRole('button', { name: de.room.quiz.nextQuestion }).click()
    await host.getByRole('button', { name: de.room.quiz.revealSolution }).click()
    await host.getByRole('button', { name: de.room.quiz.finish }).click()
    await expect(host.getByText(de.room.quiz.saved)).toBeVisible()
    await host.getByRole('button', { name: de.room.quiz.endQuiz }).click()
    await host.getByRole('alertdialog').getByRole('button', { name: de.room.quiz.endQuiz }).click()

    await host.getByRole('button', { name: de.room.menu.label }).click()
    await host.getByRole('button', { name: de.room.menu.close }).click()
    await host.getByRole('alertdialog').getByRole('button', { name: de.room.menu.close }).click()
    await expect(host).toHaveURL(/\/admin$/)
    await expect(student.getByRole('heading', { name: de.room.closed })).toBeVisible()

    await host.context().close()
    await student.context().close()
  })
}
