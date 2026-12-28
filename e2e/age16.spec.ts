import { expect, test, type Page } from '@playwright/test'
import { mockDeleteAccountFunction } from './deleteAccountMock'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectSosOnScreen,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
} from './helpers'
import { mockKinServer } from './kinMock'
import { mockProfileServer, type ProfileRow } from './profileMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * 16 or older (M7 task 3, RK-239, D77): asked once of every rider before anything else, and of a
 * guest before they look around. It can't be closed; the SOS pill stays above it.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const card = (page: Page) => page.locator('.ask-once[role="dialog"]')
const heading = (page: Page) => card(page).getByRole('heading', { level: 2 })

async function start(page: Page, row: Partial<ProfileRow>, lang = 'en') {
  await mockSupabaseAuth(page)
  const server = await mockProfileServer(page, row)
  await mockKinServer(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return server
}

test('a rider who is already here is asked once, and can not close it', async ({ page }) => {
  const errors = collectErrors(page)
  const server = await start(page, { age_confirmed_at: null })
  await page.goto('/')
  await expect(heading(page)).toHaveText('Are you 16 or older?')
  await expect(card(page).getByRole('button', { name: 'Close' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(heading(page)).toHaveText('Are you 16 or older?')
  await expectSosOnScreen(page)

  await card(page).getByRole('button', { name: "Yes, I'm 16 or older" }).click()
  // Their other questions were answered long ago: nothing more.
  await expect(card(page)).toHaveCount(0)
  expect(server.row.age_confirmed_at).not.toBeNull()
  await page.reload()
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a new rider answers it first, then picks a handle', async ({ page }) => {
  await start(page, { age_confirmed_at: null, find_me_asked_at: null })
  await page.goto('/')
  await expect(card(page)).toContainText('Step 1 of 3')
  await card(page).getByRole('button', { name: "Yes, I'm 16 or older" }).click()
  await expect(heading(page)).toHaveText('Pick your nickname')
  await expect(card(page)).toContainText('Step 2 of 3')
  await expect(card(page).getByRole('button', { name: 'Close' })).toBeVisible()
})

test('someone younger can delete the account from the card, with two taps', async ({ page }) => {
  await start(page, { age_confirmed_at: null })
  const deletion = await mockDeleteAccountFunction(page)
  await page.goto('/')
  await card(page).getByRole('button', { name: "No, I'm younger" }).click()
  await expect(heading(page)).toHaveText("RoadKin isn't for you yet")
  await card(page).getByRole('button', { name: 'Delete my account' }).click()
  expect(deletion.requests).toHaveLength(0)
  await card(page).getByRole('button', { name: 'Tap again to delete everything' }).click()
  await expect(page).toHaveURL(/\/sign-in$/)
  expect(deletion.requests).toHaveLength(1)
})

test('a guest is asked too; someone younger is not let in', async ({ page }) => {
  await mockSupabaseAuth(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, 'en')
  await page.goto('/sign-in')
  await page.getByRole('button', { name: 'Continue as guest' }).click()
  await page.getByRole('button', { name: "No, I'm younger" }).click()
  await expect(page.getByRole('dialog').getByRole('status')).toContainText(
    "RoadKin isn't for you yet",
  )
  expect(await page.evaluate(() => localStorage.getItem('roadkin.guest'))).toBeNull()
  await page.getByRole('button', { name: "Yes, I'm 16 or older" }).click()
  await expect(page).toHaveURL(/\/$/)
})

for (const lang of LANGUAGE_CODES) {
  test(`the question and the answer for someone younger fit a phone (${lang})`, async ({
    page,
  }) => {
    await start(page, { age_confirmed_at: null }, lang)
    const fits = async () => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
    }
    await page.goto('/')
    await expect(heading(page)).toHaveText(text(lang, 'kin.askOnce.ageTitle'))
    await fits()
    await card(page)
      .getByRole('button', { name: text(lang, 'kin.askOnce.ageNo') })
      .click()
    await expect(heading(page)).toHaveText(text(lang, 'kin.askOnce.youngTitle'))
    await fits()
  })
}
