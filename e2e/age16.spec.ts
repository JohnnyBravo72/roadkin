import { expect, test, type Page } from '@playwright/test'
import { mockDeleteAccountFunction } from './deleteAccountMock'
import { FAKE_SUPABASE_URL, INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectSosOnScreen,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
  toastRegion,
} from './helpers'
import { LAURA, mockKinServer } from './kinMock'
import { mockProfileServer, type ProfileRow } from './profileMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * 16 or older (M7 task 3, RK-239, D77): asked once of every rider before anything else, and of a
 * guest before they look around. It can't be closed; the SOS pill stays above it.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const card = (page: Page) => page.locator('.ask-once[role="dialog"]')
const heading = (page: Page) => card(page).getByRole('heading', { level: 2 })

async function start(page: Page, row: Partial<ProfileRow>, lang = 'en') {
  await mockSupabaseAuth(page)
  const server = await mockProfileServer(page, row)
  const kin = await mockKinServer(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return Object.assign(server, { kin })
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

// ---------- asked where it matters (project owner, 30 Dec 2026) ----------
const question = (page: Page) => page.locator('dialog.age-question')

/** RoadKin is open and never asked; from now on the database refuses this until the rider answers. */
async function refusedUntilAnswered(page: Page, lang = 'en') {
  const server = await start(page, {}, lang)
  const refused: string[] = []
  for (const fn of ['send_kin_request', 'create_kin_invite']) {
    await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/${fn}`, async (route) => {
      if (route.request().method() === 'OPTIONS' || server.row.age_confirmed_at) {
        return route.fallback()
      }
      refused.push(fn)
      return route.fulfill({
        status: 403,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'application/json',
        body: JSON.stringify({ code: '42501', message: 'account.age' }),
      })
    })
  }
  return Object.assign(server, { refused })
}

async function openRider(page: Page, server: { row: ProfileRow }) {
  await page.goto(`/friends/${LAURA.id}?via=laura.v`)
  await expect(page.getByRole('heading', { level: 1, name: 'Laura Vītola' })).toBeVisible()
  server.row.age_confirmed_at = null
}

test('a friend request asks the question there, and goes on after a yes', async ({ page }) => {
  const server = await refusedUntilAnswered(page)
  await openRider(page, server)
  const add = page.getByRole('button', { name: 'Add friend', exact: true })
  await add.click()
  await expect(question(page).getByRole('heading')).toHaveText('Are you 16 or older?')
  await expect(question(page).getByRole('heading')).toBeFocused()

  // Closed: nothing is sent, and the screen says what is missing. The next tap asks again.
  await question(page).getByRole('button', { name: 'Close' }).click()
  await expect(question(page)).toHaveCount(0)
  await expect(page.getByText(/^First say that you are 16 or older/)).toBeVisible()
  expect(server.kin.requests).toHaveLength(0)
  await add.click()
  await expect(question(page).getByRole('heading')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(question(page)).toHaveCount(0)

  await add.click()
  await question(page).getByRole('button', { name: "Yes, I'm 16 or older" }).click()
  await expect(question(page)).toHaveCount(0)
  await expect(toastRegion(page)).toContainText('Request sent to Laura Vītola.')
  expect(server.row.age_confirmed_at).not.toBeNull()
  expect(server.kin.requests).toHaveLength(1)
  expect(server.refused).toHaveLength(3)
})

test('it opens above an open sheet, and the sheet goes on', async ({ page }) => {
  const server = await refusedUntilAnswered(page)
  await page.goto('/friends')
  await page.getByRole('button', { name: 'Invite a friend' }).click()
  const sheet = page.getByRole('dialog', { name: 'Invite a friend' })
  server.row.age_confirmed_at = null
  await sheet.getByRole('button', { name: 'Create an invite' }).click()
  await question(page).getByRole('button', { name: "Yes, I'm 16 or older" }).click()
  await expect(sheet.getByRole('button', { name: 'Copy link' })).toBeVisible()
})

test('someone younger can sign out from it; Back closes it', async ({ page }) => {
  const server = await refusedUntilAnswered(page)
  await page.goto('/friends?tab=find')
  await page.getByRole('searchbox', { name: 'Name or nickname' }).fill('laura.v')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByRole('link', { name: /Laura Vītola/ }).click()
  const add = page.getByRole('button', { name: 'Add friend', exact: true })
  await expect(add).toBeVisible()
  server.row.age_confirmed_at = null
  await add.click()
  await expect(question(page)).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/tab=find/)
  await expect(question(page)).toHaveCount(0)

  server.row.age_confirmed_at = '2026-12-02T09:00:00Z'
  await openRider(page, server)
  await add.click()
  await question(page).getByRole('button', { name: "No, I'm younger" }).click()
  await expect(question(page).getByRole('heading')).toHaveText("RoadKin isn't for you yet")
  await question(page).getByRole('button', { name: 'Sign out' }).click()
  await expect(question(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Sign in or create account' })).toBeVisible()
  await expect(add).toHaveCount(0)
  expect(server.kin.requests).toHaveLength(0)
})

for (const lang of LANGUAGE_CODES) {
  test(`the question in place fits a phone (${lang})`, async ({ page }) => {
    const server = await refusedUntilAnswered(page, lang)
    await openRider(page, server)
    await page.getByRole('button', { name: text(lang, 'kin.rider.add'), exact: true }).click()
    await expect(question(page).getByRole('heading')).toHaveText(text(lang, 'kin.askOnce.ageTitle'))
    await page.evaluate(() => document.fonts.ready)
    await expectNoHorizontalOverflow(page)
    await expectWordsFit(page)
    await page.screenshot({ path: `test-results/age-${lang}.png` })
    await question(page)
      .getByRole('button', { name: text(lang, 'kin.askOnce.ageNo') })
      .click()
    await expectWordsFit(page)
    await page.screenshot({ path: `test-results/young-${lang}.png` })
  })
}
