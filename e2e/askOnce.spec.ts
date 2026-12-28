import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  sosButton,
  startInLanguage,
  text,
} from './helpers'
import { mockKinServer } from './kinMock'
import { mockProfileServer, type ProfileServer } from './profileMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Ask once (RK-164, D13): after the first sign-in a new rider picks an @handle (or keeps the
 * generated one) and answers "Can riders find you by name?", once per account. The card covers
 * the screen and the tab bar; the SOS pill stays above it. A fake Supabase answers.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

/** The card (the shared bottom sheet is a dialog with a heading too). */
const card = (page: Page) => page.locator('.ask-once[role="dialog"]')
const heading = (page: Page) => card(page).getByRole('heading', { level: 2 })

async function start(page: Page, lang: string): Promise<ProfileServer> {
  await mockSupabaseAuth(page)
  const server = await mockProfileServer(page, { find_me_asked_at: null })
  await mockKinServer(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return server
}

/** Nothing on the card scrolls sideways, every word fits, every control is 44 px. */
async function expectCardFits(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  await expectNoHorizontalOverflow(page)
  const sideways = await page.evaluate(() => {
    const el = document.querySelector('.ask-once')
    return el ? el.scrollWidth - el.clientWidth : -1
  })
  expect(sideways).toBe(0)
  await expectWordsFit(page)
  await expectTouchTargets(page)
}

for (const lang of LANGUAGE_CODES) {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 375, height: 667 },
  ]) {
    test(`a new rider is asked once (${lang}, ${viewport.width}×${viewport.height})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      const errors = collectErrors(page)
      const server = await start(page, lang)
      await page.goto('/')

      // Step 1: the @handle, with the generated one filled in.
      await expect(heading(page)).toHaveText(text(lang, 'kin.askOnce.handleTitle'))
      await expect(card(page).getByRole('textbox')).toHaveValue('rider_k7qm4x')
      await expect(page.locator('.tabbar')).not.toBeInViewport()
      await expect(
        page.getByRole('button', { name: text(lang, 'sos.buttonLabel') }),
      ).toBeInViewport()
      await expectCardFits(page)

      // Keeping it: nothing is saved, on to the question.
      await card(page)
        .getByRole('button', { name: text(lang, 'kin.askOnce.continue') })
        .click()
      await expect(heading(page)).toHaveText(text(lang, 'kin.askOnce.findTitle'))
      await expect(heading(page)).toBeFocused()
      await expectCardFits(page)

      await card(page)
        .getByRole('button', { name: text(lang, 'kin.askOnce.findYes') })
        .click()
      await expect(card(page)).toHaveCount(0)
      await expect(page.locator('.tabbar')).toBeInViewport()
      expect(server.findMeAnswers).toEqual([true])
      expect(server.row.findable_by).toBe('everyone')
      expect(server.row.handle_changed_at).toBeNull()

      // Once per account: not again after a reload.
      await page.reload()
      await expect(page.locator('.tabbar')).toBeInViewport()
      await expect(page.locator('.ask-once')).toHaveCount(0)
      expect(errors).toEqual([])
    })
  }
}

test('closing the card keeps "only by my nickname or QR"', async ({ page }) => {
  const server = await start(page, 'en')
  await page.goto('/')
  await expect(heading(page)).toHaveText('Pick your nickname')
  await card(page).getByRole('button', { name: 'Close' }).click()
  await expect(card(page)).toHaveCount(0)
  await expect.poll(() => server.findMeAnswers).toEqual([false])
  expect(server.row.findable_by).toBe('link')
})

test('typed capitals become small letters at once, where the cursor is', async ({ page }) => {
  await start(page, 'lv')
  await page.goto('/')
  const field = card(page).getByRole('textbox', { name: 'Segvārds' })
  await field.fill('')
  await field.pressSequentially('Jais.B')
  await expect(field).toHaveValue('jais.b')
  for (let i = 0; i < 4; i++) await field.press('ArrowLeft')
  await field.pressSequentially('NN')
  await expect(field).toHaveValue('jannis.b')
  await page.screenshot({ path: 'test-results/nickname-lv.png' })
})

test('a picked nickname is saved before the question', async ({ page }) => {
  const server = await start(page, 'en')
  await page.goto('/')
  await card(page).getByRole('textbox', { name: 'Nickname' }).fill('@Martins.O')
  await card(page).getByRole('button', { name: 'Continue' }).click()
  await expect(heading(page)).toHaveText('Can riders find you by name?')
  expect(server.row.handle).toBe('martins.o')

  await card(page).getByRole('button', { name: 'Only by my nickname or QR' }).click()
  await expect(card(page)).toHaveCount(0)
  expect(server.findMeAnswers).toEqual([false])
  expect(server.row.findable_by).toBe('link')
})

test('SOS still opens over the card', async ({ page }) => {
  await start(page, 'en')
  await page.goto('/')
  await expect(heading(page)).toHaveText('Pick your nickname')
  // A tap shows the hint, a second tap asks to confirm (sos.spec.ts covers the 2-second hold).
  await sosButton(page).click()
  await sosButton(page).click()
  await page
    .getByRole('dialog', { name: 'Open SOS?' })
    .getByRole('button', { name: 'Open SOS' })
    .click()
  await expect(
    page.getByRole('dialog', { name: 'SOS', exact: true }).getByRole('link', { name: 'Call 112' }),
  ).toBeVisible()
  // Escape closes the SOS sheet, not the card under it.
  await page.keyboard.press('Escape')
  await expect(page.locator('.sheet')).not.toHaveClass(/is-open/)
  await expect(heading(page)).toHaveText('Pick your nickname')
})
