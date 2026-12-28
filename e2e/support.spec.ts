import { expect, test } from '@playwright/test'
import { SUPPORT_EMAIL } from '../src/lib/support'
import {
  collectErrors,
  expectCardsFit,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
} from './helpers'

/**
 * Settings › Help and support (M13 task 4; RK-131, RK-132, RK-214): Call 112 first, the common
 * questions, and the two emails to the team, which say nothing about the rider.
 */
test.use({ reducedMotion: 'reduce' })

test('a guest reaches Help from Settings: Call 112 first, and a question opens its answer', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await startInLanguage(page, 'en')
  await page.goto('/settings')
  await page.getByRole('link', { name: 'Help and support' }).click()
  await expect(page).toHaveURL(/\/settings\/help$/)
  await expect(page.getByRole('link', { name: 'Call 112' })).toHaveAttribute('href', 'tel:112')

  const answer = page.getByText(/^The friends you picked in Settings/)
  await expect(answer).toBeHidden()
  await page.getByText('Who gets my SOS?').click()
  await expect(answer).toBeVisible()

  await expect(page.getByRole('link', { name: /Something wrong on the map/ })).toHaveAttribute(
    'href',
    /^https:\/\/www\.openstreetmap\.org\//,
  )

  // Contact support: an empty email. Report a problem: the version and the phone, nothing else.
  const mail = async (name: RegExp) => {
    const href = (await page.getByRole('link', { name }).getAttribute('href'))!
    expect(href.startsWith(`mailto:${SUPPORT_EMAIL}?`)).toBe(true)
    return new URL(href).searchParams
  }
  const ask = await mail(/^Contact support/)
  expect(ask.get('subject')).toBe('RoadKin: question')
  expect(ask.get('body')).toBeNull()
  const problem = await mail(/^Report a problem/)
  expect([...problem.keys()]).toEqual(['subject', 'body'])
  expect(problem.get('body')).toMatch(
    /^What happened\?\s+What did you expect\?\s+---\r\nApp version: \d+\.\d+\.\d+[^\r\n]*\r\nPhone: [\w ]+, in the browser$/,
  )
  expect(errors).toEqual([])
})

for (const lang of LANGUAGE_CODES) {
  test(`every answer fits a phone (${lang})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await startInLanguage(page, lang)
    await page.goto('/settings/help')
    await expect(
      page.getByRole('heading', { name: text(lang, 'settings.help.title'), level: 1 }),
    ).toBeVisible()
    for (const question of await page.locator('.faq summary').all()) await question.click()
    await expect(page.locator('.faq[open]')).toHaveCount(11)
    await page.evaluate(() => document.fonts.ready)
    await expectNoHorizontalOverflow(page)
    await expectWordsFit(page)
    await expectTouchTargets(page)
    await expectCardsFit(page)
    await page.setViewportSize({ width: 360, height: 2600 })
    await page.screenshot({ path: testInfo.outputPath(`help-${lang}.png`) })
  })
}
