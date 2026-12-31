import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { clearRequestLimits } from '../requestLimits.js'
import { PASSWORD, USERNAME } from '../urls.js'

// The app starts in German, so labels are read from the translation file.
const de = JSON.parse(
  readFileSync(new URL('../../frontend/src/i18n/locales/de.json', import.meta.url), 'utf8'),
)
const editor = de.admin.quizEditor
const list = de.admin.quizzes

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)
const CONTENT = 'What does this print? $a^2$\n\n```java\nSystem.out.println(1 + 1);\n```'

async function logIn(page: Page) {
  await page.goto('/admin/login')
  await page.locator('#username').fill(USERNAME)
  await page.locator('#password').fill(PASSWORD)
  await page.getByRole('button', { name: de.admin.login.signIn }).click()
  await expect(page).toHaveURL(/\/admin$/)
}

const card = (page: Page, number: number) =>
  page.getByRole('region', { name: `${editor.questionContent} ${number}`, exact: true })
const preview = (page: Page, number: number) => card(page, number).getByRole('region', { name: editor.preview })
const field = (page: Page, number: number, name: string) =>
  card(page, number).getByRole('textbox', { name, exact: true })
const saveButton = (page: Page) => page.getByRole('button', { name: editor.save, exact: true })
const correct = (page: Page, option: number) =>
  card(page, 1).getByRole('checkbox', {
    name: editor.isCorrect.replace('{{option}}', `${editor.optionLabel} ${option}`),
  })

// Every test comes from one address, so this one must not use up what the others need.
test.beforeAll(clearRequestLimits)
test.afterAll(clearRequestLimits)

test('a quiz with image, code, formula and two correct answers survives editing', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text())
  })
  page.on('pageerror', (error) => problems.push(error.message))
  const scripts: string[] = []
  page.on('request', (request) => scripts.push(request.url()))

  // Visitors do not download the Markdown renderer.
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  expect(scripts.filter((url) => url.includes('RichText'))).toEqual([])

  await logIn(page)
  await page.goto('/admin/quizzes/new')
  const title = `Editor ${Date.now()}`
  await page.getByRole('textbox', { name: editor.quizTitle }).fill(title)
  await page.getByRole('button', { name: editor.addQuestion }).click()

  // Nothing is dropped silently: the empty fields are named.
  await saveButton(page).click()
  await expect(card(page, 1).getByText(editor.problems.REQUIRED)).toHaveCount(3)

  await card(page, 1).getByRole('combobox').selectOption('multiple_choice')
  await field(page, 1, editor.questionContent).fill(CONTENT)
  await card(page, 1).getByRole('button', { name: editor.addOption }).click()
  for (const [i, text] of ['`2`', '11', '$1+1$'].entries()) {
    await field(page, 1, `${editor.optionLabel} ${i + 1}`).fill(text)
  }
  await expect(card(page, 1).getByText(editor.survey)).toBeVisible()
  await correct(page, 1).check()
  await correct(page, 3).check()
  await card(page, 1).locator('input[type="file"]').setInputFiles({ name: 'pixel.png', mimeType: 'image/png', buffer: PIXEL })
  await expect(card(page, 1).getByRole('button', { name: editor.removeImage })).toBeVisible()

  const shown = preview(page, 1)
  await expect(shown.locator('pre code.hljs.language-java .hljs-number').first()).toBeVisible()
  await expect(shown.locator('.katex').first()).toBeVisible()
  // Against a deployment, the security policy must not strip the layout of the formulas.
  await expect.poll(() => shown.locator('.katex [style]').first().evaluate((el: HTMLElement) => el.style.length)).toBeGreaterThan(0)
  // The formula is laid out, with the fonts that come with the package.
  await expect.poll(() => page.evaluate(() => document.fonts.check('16px KaTeX_Main'))).toBe(true)

  // A second question, moved to the front and back with the buttons.
  await page.getByRole('button', { name: editor.addQuestion }).click()
  await card(page, 2).getByRole('combobox').selectOption('open_text')
  await field(page, 2, editor.questionContent).fill('Why?')
  await card(page, 2).getByRole('button', { name: editor.moveUp }).press('Enter')
  await expect(field(page, 1, editor.questionContent)).toHaveValue('Why?')
  await card(page, 1).getByRole('button', { name: editor.moveDown }).press('Enter')

  await saveButton(page).click()
  await expect(page.getByText(editor.saveSuccess)).toBeVisible()
  await expect(page).toHaveURL(/\/admin\/quizzes\/[0-9a-f-]{36}\/edit$/)
  await expect(page.getByText(editor.unsaved)).toHaveCount(0)

  await page.reload()
  await expect(field(page, 1, editor.questionContent)).toHaveValue(CONTENT)
  await expect(field(page, 2, editor.questionContent)).toHaveValue('Why?')
  await expect(field(page, 1, `${editor.optionLabel} 3`)).toHaveValue('$1+1$')
  await expect(correct(page, 1)).toBeChecked()
  await expect(correct(page, 2)).not.toBeChecked()
  await expect(correct(page, 3)).toBeChecked()
  await expect
    .poll(() => preview(page, 1).locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1)

  // Markdown cannot run anything or load anything from elsewhere.
  await field(page, 2, editor.questionContent).fill(
    '<script>window.hacked = 1</script>\n\nText <script>window.hacked = 1</script> [link](javascript:alert(1)) ![x](http://example.invalid/x.png) [safe](https://example.org)',
  )
  await expect(preview(page, 2).getByRole('link', { name: 'safe' })).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(preview(page, 2).locator('script, img, a[href^="javascript"]')).toHaveCount(0)
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false)
  expect(scripts.filter((url) => url.includes('example.invalid'))).toEqual([])

  // Leaving with unsaved changes asks first.
  await page.getByRole('button', { name: list.title }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: de.common.cancel }).click()
  await expect(page).toHaveURL(/\/edit$/)

  // Another tab saves first: nothing is overwritten, a copy is offered.
  const other = await page.context().newPage()
  await other.goto(page.url())
  await field(other, 2, editor.questionContent).fill('From the other tab')
  await saveButton(other).click()
  await expect(other.getByText(editor.saveSuccess)).toBeVisible()
  await other.close()
  await saveButton(page).click()
  await expect(page.getByText(de.errors.QUIZ_CHANGED)).toBeVisible()
  problems.splice(0, problems.length, ...problems.filter((text) => !text.includes('409')))
  const before = page.url()
  await page.getByRole('button', { name: editor.saveAsCopy }).click()
  await expect(page).not.toHaveURL(before)
  await expect(page.getByRole('textbox', { name: editor.quizTitle })).toHaveValue(`${title} (Copy)`)

  // The list: search, copy, export, import and delete.
  await page.getByRole('button', { name: list.title }).click()
  await page.getByRole('searchbox').fill(title)
  const items = page.getByRole('listitem').filter({ hasText: title })
  await expect(items).toHaveCount(2)
  const original = items.filter({ hasNotText: '(Copy)' })
  await original.getByRole('button', { name: list.copy }).click()
  await expect(items).toHaveCount(3)
  const download = page.waitForEvent('download')
  await original.getByRole('link', { name: list.export }).click()
  const file = await (await download).path()
  await page.locator('input[type="file"]').setInputFiles({
    name: 'quiz.json',
    mimeType: 'application/json',
    buffer: readFileSync(file),
  })
  await expect(items).toHaveCount(4)
  await original.first().getByRole('button', { name: list.delete }).click()
  const question = page.getByRole('alertdialog')
  await expect(question).toContainText(title)
  await question.getByRole('button', { name: de.common.delete }).click()
  await expect(items).toHaveCount(3)

  expect(problems).toEqual([])
})
