import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { mockDeleteAccountFunction, type DeleteAccountMock } from './deleteAccountMock'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  HOME_TITLE,
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  LANGUAGE_CODES,
  LANGUAGE_STORAGE_KEY,
  toastRegion,
} from './helpers'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, RIDER, type AuthMock } from './supabaseMock'

/**
 * Delete account (M1 task 5: RK-027) against a fake Supabase and a fake delete-account
 * function: nothing here reaches the real project. What the function itself deletes is tested
 * in supabase/functions/delete-account/handler.test.ts and supabase/tests.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const wordField = (page: Page) => page.getByRole('textbox', { name: 'Type DELETE to confirm' })

/** The Supabase session this browser keeps (none once signed out). */
const storedSessions = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => key.endsWith('-auth-token')))

/** The claims inside a "Bearer <JWT>" header. */
function claimsOf(authorization: string | null): Record<string, unknown> {
  const token = /^Bearer (.+)$/.exec(authorization ?? '')?.[1] ?? ''
  return JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()) as Record<
    string,
    unknown
  >
}

let auth: AuthMock
let deleteAccount: DeleteAccountMock

test.beforeEach(async ({ page }) => {
  auth = await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  deleteAccount = await mockDeleteAccountFunction(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
})

/** Signs in with a password and opens Home › Settings › Account and profile. */
async function signInToAccount(page: Page) {
  await page.goto('/sign-in')
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(RIDER.email)
  await page.getByLabel('Password', { exact: true }).fill('right-password')
  await button(page, 'Sign in & ride').click()
  await expect(heading(page, HOME_TITLE)).toBeVisible()
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('link', { name: 'Account and profile' }).click()
  await expect(heading(page, 'Account and profile')).toBeVisible()
}

async function openDeleteAccount(page: Page) {
  await page.getByRole('link', { name: 'Delete account', exact: true }).click()
  await expect(heading(page, 'Delete account')).toBeVisible()
}

test.describe('delete account (390×844)', () => {
  test('from Account and profile: type DELETE, delete, and the rider is signed out on Sign in', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    await signInToAccount(page)
    expect(await storedSessions(page)).toHaveLength(1)
    await openDeleteAccount(page)
    await expect(page.getByText('your profile photo')).toBeVisible()
    await expect(page.getByText(/This can't be undone/)).toBeVisible()

    const remove = button(page, 'Delete my account')
    await expect(remove).toBeDisabled()
    await wordField(page).fill('delet')
    await expect(remove).toBeDisabled()
    await wordField(page).fill('delete')
    await expect(remove).toBeEnabled()
    await remove.click()

    await expect(toastRegion(page)).toHaveText('Your account has been deleted.')
    await expect(heading(page, /Find your road/)).toBeVisible()
    await expect(page).toHaveURL('/sign-in')

    // The function was asked once, with the rider's own session and the confirmation only.
    expect(deleteAccount.requests).toHaveLength(1)
    const [call] = deleteAccount.requests
    expect(call.body).toEqual({ confirm: 'delete my account' })
    expect(claimsOf(call.authorization)).toMatchObject({ sub: RIDER.id, role: 'authenticated' })

    // This device forgot the session.
    expect(auth.calls('logout')[0].query.scope).toBe('local')
    expect(await storedSessions(page)).toEqual([])
    await page.goto('/')
    await expect(page).toHaveURL('/sign-in')
    expect(errors).toEqual([])
  })

  test('the last admin is told why the account stays', async ({ page }) => {
    await page.route('**/rest/v1/rpc/am_i_last_admin', (route) => route.fulfill({ json: true }))
    await signInToAccount(page)
    await openDeleteAccount(page)
    await expect(page.getByText(/RoadKin has no other active admin/)).toBeVisible()
    await wordField(page).fill('delete')
    await expect(button(page, 'Delete my account')).toBeDisabled()
  })

  test('when the deletion fails, the rider stays signed in here and can try again', async ({
    page,
  }) => {
    deleteAccount.answers.push({ status: 500, body: { error: 'storage' } })
    await signInToAccount(page)
    await openDeleteAccount(page)
    await wordField(page).fill('DELETE')
    await button(page, 'Delete my account').click()

    await expect(page.getByRole('alert')).toHaveText("Your account wasn't deleted. Try again.")
    await expect(heading(page, 'Delete account')).toBeVisible()
    expect(await storedSessions(page)).toHaveLength(1)
    expect(auth.calls('logout')).toEqual([])

    await button(page, 'Delete my account').click()
    await expect(page).toHaveURL('/sign-in')
    expect(deleteAccount.requests).toHaveLength(2)
  })

  test('no connection on the way: nothing deleted, said so', async ({ page }) => {
    deleteAccount.answers.push('offline')
    await signInToAccount(page)
    await openDeleteAccount(page)
    await wordField(page).fill('DELETE')
    await button(page, 'Delete my account').click()

    await expect(page.getByRole('alert')).toHaveText(
      'No connection. Your account is still here. Check your internet and try again.',
    )
    expect(await storedSessions(page)).toHaveLength(1)
  })

  test('a session the server no longer accepts: signed out here, and told so', async ({ page }) => {
    deleteAccount.answers.push({ status: 401, body: { error: 'unauthorized' } })
    await signInToAccount(page)
    await openDeleteAccount(page)
    await wordField(page).fill('DELETE')
    await button(page, 'Delete my account').click()

    await expect(toastRegion(page)).toHaveText(
      'Signed out. If your account still exists, sign in and try again.',
    )
    await expect(page).toHaveURL('/sign-in')
    expect(await storedSessions(page)).toEqual([])
  })

  test('offline, the button waits for a connection', async ({ page, context }) => {
    await signInToAccount(page)
    await openDeleteAccount(page)
    await wordField(page).fill('DELETE')
    await context.setOffline(true)
    await expect(button(page, 'Delete my account')).toBeDisabled()
    await expect(page.getByText('Deleting needs a connection.')).toBeVisible()
    await context.setOffline(false)
    await expect(button(page, 'Delete my account')).toBeEnabled()
    expect(deleteAccount.requests).toEqual([])
  })

  test('Keep my account goes back to Account and profile, signed in', async ({ page }) => {
    await signInToAccount(page)
    await openDeleteAccount(page)
    await button(page, 'Keep my account').click()
    await expect(heading(page, 'Account and profile')).toBeVisible()
    expect(deleteAccount.requests).toEqual([])
  })
})

/** Each language's word and button, from the language files. */
function deleteTexts(lang: string): { word: string; submit: string; typeWord: string } {
  const strings = JSON.parse(
    readFileSync(new URL(`../src/i18n/${lang}.json`, import.meta.url), 'utf8'),
  ) as { deleteAccount: { word: string; submit: string; typeWord: string } }
  const { word, submit, typeWord } = strings.deleteAccount
  return { word, submit, typeWord: typeWord.replace('{{word}}', word) }
}

for (const lang of LANGUAGE_CODES) {
  test(`Delete account fits at 390×844 with 44 px touch targets; the word typed plainly counts (${lang})`, async ({
    page,
  }) => {
    const errors = collectErrors(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await signInToAccount(page)
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      [LANGUAGE_STORAGE_KEY, lang],
    )

    await page.goto('/settings/account')
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await expect(page.locator('.row-link--muted')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await expectNoHorizontalOverflow(page)
    await expectTouchTargets(page)

    await page.goto('/settings/delete-account')
    const { word, submit, typeWord } = deleteTexts(lang)
    // Lower case, no accents: as a rider might type it on a phone (DZĒST → dzest).
    const plain = word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    await page.getByRole('textbox', { name: typeWord }).fill(plain)
    await expect(button(page, submit)).toBeEnabled()
    await page.evaluate(() => document.fonts.ready)
    await expectNoHorizontalOverflow(page)
    await expectTouchTargets(page)
    expect(errors).toEqual([])
  })
}
