import { expect, test } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  expectCardsFit,
  expectNoHorizontalOverflow,
  expectSosOnScreen,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
} from './helpers'
import { coastQuest, mockQuestsServer } from './questsMock'

/**
 * Cards keep their text off their edges (project owner, 28 Dec 2026). Every screen's own layout
 * test checks it through expectWordsFit; here: that the check does fail on a bad card, and the
 * one screen without a layout test.
 */
for (const [what, css, says] of [
  ['text touching the edge', '.quest-challenges-link { padding: 0 !important }', 'from the side'],
  [
    'text running over the edge',
    '.quest-challenges-link b { display: block; width: 600px; white-space: nowrap; font-size: 40px }',
    'from the side',
  ],
  [
    'an underlined link',
    '.quest-challenges-link { text-decoration: underline !important }',
    'is underlined',
  ],
  [
    'words on a drawing',
    '.quest-tile .photo-tile__body { margin-top: -40px }',
    'stands on a drawing',
  ],
  [
    'content under the tab bar',
    '.quest-challenges-link { min-height: 900px } .inner { padding-bottom: 0 !important }',
    'ends under the tab bar',
  ],
]) {
  test(`the card check fails on ${what}`, async ({ page }) => {
    await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
    await mockQuestsServer(page, [coastQuest()])
    await page.goto('/quest')
    await expect(page.locator('.quest-challenges-link')).toBeVisible()
    await expectCardsFit(page)
    await page.addStyleTag({ content: css })
    const failed = await expectCardsFit(page).then(
      () => '',
      (error: Error) => error.message,
    )
    expect(failed).toContain(says)
    for (const width of [300, 360, 390, 412]) expect(failed).toContain(`${width} px`)
  })
}

for (const lang of LANGUAGE_CODES) {
  test(`the recording test page fits a phone (${lang})`, async ({ page }) => {
    await startInLanguage(page, lang)
    await page.goto('/settings/about/recording-test')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await expectNoHorizontalOverflow(page)
    await expectWordsFit(page)
    await expectTouchTargets(page)
    await expectSosOnScreen(page)
  })
}
