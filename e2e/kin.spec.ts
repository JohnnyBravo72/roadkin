import { expect, test, type Page } from '@playwright/test'
import { GUEST_STORAGE_KEY, INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  toastRegion,
} from './helpers'
import { ANDRIS, ANDRIS_CODE, mockKinServer, NEW_CODE, type KinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, RIDER } from './supabaseMock'

/**
 * Kin links (M2 task 1, RK-155) against a fake Supabase: nothing here reaches the real
 * project. The rules themselves (codes, the shared limit, who sees what) are tested in
 * supabase/tests/kin.test.sql.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const heading = (page: Page, level: 1 | 2, name: string | RegExp) =>
  page.getByRole('heading', { level, name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

let kin: KinServer

test.beforeEach(async ({ page }) => {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  kin = await mockKinServer(page, [
    {
      rider_id: '00000000-0000-4000-8000-0000000001b1',
      display_name: 'Elīna',
      avatar_path: null,
      bike_model: 'Ténéré 700',
      kin_since: '2026-12-01T10:00:00+00:00',
    },
  ])
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
})

async function signIn(page: Page) {
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(RIDER.email)
  await page.getByLabel('Password', { exact: true }).fill('right-password')
  await button(page, 'Sign in & ride').click()
}

/** No Kin code ever travels in an address to Supabase: only in request bodies. */
function expectCodesOnlyInBodies() {
  for (const call of kin.calls) {
    expect(call.url).not.toMatch(new RegExp(`${ANDRIS_CODE}|${NEW_CODE}`, 'i'))
  }
}

test('a rider makes an invite and copies a link to the root page with the code after #', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/sign-in')
  await signIn(page)
  await expect(heading(page, 1, 'Home')).toBeVisible()
  await page.getByRole('link', { name: 'Friends', exact: true }).click()
  await expect(heading(page, 1, 'Friends')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Elīna' })).toContainText('Ténéré 700')

  await button(page, 'Create an invite').click()
  await expect(page.getByText('H4RV-9NQT')).toBeVisible()
  await expect(page.getByText('Works once, until 11 December.')).toBeVisible()

  await button(page, 'Copy link').click()
  await expect(toastRegion(page)).toContainText('Invite link copied.')
  const origin = new URL(page.url()).origin
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `${origin}/#kin=${NEW_CODE}`,
  )

  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)
  expectCodesOnlyInBodies()
  expect(errors).toEqual([])
})

test('an invite link opened before signing in waits through Sign in, then the rider accepts it', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await page.goto('/#kin=k7qm-4xpa')
  await expect(page).toHaveURL(/\/sign-in$/)
  await expect(button(page, 'Sign in & ride')).toBeVisible()
  // The code left the address at once: not in history, a bookmark or a screenshot.
  expect(page.url()).not.toContain('kin=')

  await signIn(page)
  await expect(heading(page, 1, 'Friends')).toBeVisible()
  await expect(heading(page, 2, 'Andris Ozols invited you to be friends')).toBeVisible()
  await expect(page.getByText(ANDRIS.bike_model)).toBeVisible()
  expect(kin.calls.filter((c) => c.fn === 'peek_kin_invite')).toEqual([
    expect.objectContaining({ body: { code: ANDRIS_CODE } }),
  ])

  await button(page, 'Add as friend').click()
  await expect(toastRegion(page)).toContainText('You and Andris Ozols are now friends.')
  await expect(heading(page, 2, 'Andris Ozols invited you to be friends')).toHaveCount(0)
  await expect(page.getByRole('listitem').filter({ hasText: 'Andris Ozols' })).toBeVisible()

  // Answered: going Home stays Home.
  await page.getByRole('link', { name: 'Home' }).click()
  await expect(heading(page, 1, 'Home')).toBeVisible()

  await expectTouchTargets(page)
  expectCodesOnlyInBodies()
  expect(errors).toEqual([])
})

test('a guest who opens an invite link is asked to sign in, and the invite waits', async ({
  page,
}) => {
  await page.addInitScript((key) => localStorage.setItem(key, '1'), GUEST_STORAGE_KEY)
  await page.goto('/#kin=K7QM-4XPA')
  await expect(heading(page, 1, 'Friends')).toBeVisible()
  await expect(
    page.getByText('Sign in to answer the friend invite you opened. It waits here until you do.'),
  ).toBeVisible()
  expect(kin.calls).toEqual([])

  // The rest of the app stays usable.
  await page.getByRole('link', { name: 'Quest' }).click()
  await expect(heading(page, 1, 'Quest')).toBeVisible()

  await page.goto('/sign-in')
  await signIn(page)
  await expect(heading(page, 2, 'Andris Ozols invited you to be friends')).toBeVisible()
  await button(page, 'Not now').click()
  await expect(heading(page, 2, 'Andris Ozols invited you to be friends')).toHaveCount(0)
  expect(kin.calls.some((c) => c.fn === 'accept_kin_invite')).toBe(false)
})

test("a typed code that doesn't work says why; removing Kin takes two taps", async ({ page }) => {
  await page.goto('/sign-in')
  await signIn(page)
  await expect(heading(page, 1, 'Home')).toBeVisible()
  await page.goto('/friends')
  await expect(heading(page, 1, 'Friends')).toBeVisible()

  await page.getByRole('textbox', { name: 'Invite code' }).fill('zzzz-zzz2')
  await button(page, 'Look it up').click()
  await expect(page.getByText(/This invite doesn't work/)).toBeVisible()
  await button(page, 'OK').click()
  await expect(page.getByText(/This invite doesn't work/)).toHaveCount(0)

  await button(page, 'Remove Elīna from your friends').click()
  await button(page, 'Tap again to remove Elīna from your friends').click()
  await expect(toastRegion(page)).toContainText('You and Elīna are no longer friends.')
  await expect(page.getByText('No friends yet. Invite a rider you know.')).toBeVisible()
})
