import { expect, test, type Page } from '@playwright/test'
import { FAKE_SUPABASE_URL, INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { expectSosOnScreen, openSosByHolding, startInLanguage } from './helpers'
import { mockSupabaseAuth, SESSION_STORAGE_KEY, startSignedIn } from './supabaseMock'

/**
 * Opened without a network, hours after the last time (the sign-in token lasts one hour): the rider
 * is still signed in, with SOS on the screen, and nothing the phone keeps for them is forgotten. A
 * session the server has ended does sign them out.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

/** A phone that was last used hours ago and is in riding mode. */
async function lastUsedHoursAgo(page: Page) {
  const auth = await mockSupabaseAuth(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, 'en')
  await startSignedIn(page)
  await page.addInitScript((key) => {
    const stored = JSON.parse(localStorage.getItem(key)!) as { user: { id: string } }
    const hoursAgo = Math.floor(Date.now() / 1000) - 5 * 3600
    localStorage.setItem(key, JSON.stringify({ ...stored, expires_at: hoursAgo, expires_in: 0 }))
    localStorage.setItem(
      'roadkin.riding',
      JSON.stringify({
        riderId: stored.user.id,
        riding: {
          since: new Date(Date.now() - 3_600_000).toISOString(),
          until: new Date(Date.now() + 3_600_000).toISOString(),
          rideId: null,
          destination: null,
        },
      }),
    )
  }, SESSION_STORAGE_KEY)
  return auth
}

test('without a network the rider stays signed in, with SOS and riding mode', async ({ page }) => {
  await lastUsedHoursAgo(page)
  await page.route(`${FAKE_SUPABASE_URL}/**`, (route) => route.abort('internetdisconnected'))
  await page.goto('/')

  await expect(page.getByRole('link', { name: 'Account and profile' })).toBeVisible()
  await expect(page).toHaveURL(/\/$/)
  await expectSosOnScreen(page)
  await expect(page.locator('html[data-riding]')).toHaveCount(1)
  expect(await page.evaluate(() => localStorage.getItem('roadkin.riding'))).not.toBeNull()
  await openSosByHolding(page)
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Call 112' })).toBeVisible()
})

test('a session the server has ended signs the rider out', async ({ page }) => {
  const auth = await lastUsedHoursAgo(page)
  auth.answer('token:refresh_token', {
    status: 400,
    body: { code: 'refresh_token_not_found', error_code: 'refresh_token_not_found', msg: 'gone' },
  })
  await page.goto('/')
  await expect(page).toHaveURL(/\/sign-in/)
  expect(await page.evaluate(() => localStorage.getItem('roadkin.riding'))).toBeNull()
})
