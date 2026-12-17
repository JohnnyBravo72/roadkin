import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectSosOnScreen,
  sosButton,
  startInLanguage,
  toastRegion,
} from './helpers'
import { LAURA, mockKinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockRideOutServer, rideRow } from './rideOutMock'
import { mockRidingServer, ridingRow, type RidingRow } from './ridingMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * Riding mode in the app (M6 task 4, RK-123, RK-248, D63): Start ride and End ride, the larger SOS
 * pill in the same place, and nothing but a safety alert interrupting.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const TALSI = rideRow('Talsi', {
  leader_id: LAURA.id,
  leader_name: LAURA.display_name,
  my_role: 'joined',
  rider_count: 2,
  departs_at: new Date(Date.now() + 86_400_000).toISOString(),
})
const toast = (page: Page) => toastRegion(page).locator('.toast.is-on')

async function start(page: Page, riding: RidingRow | null) {
  const auth = await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  await mockKinServer(page, {})
  const rides = await mockRideOutServer(page, { rides: [{ ...TALSI }] })
  const server = await mockRidingServer(page, riding)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, 'en')
  await startSignedIn(page)
  return { server, rides, realtime: auth.realtime }
}

const middleOf = async (page: Page) => {
  const box = (await sosButton(page).boundingBox())!
  return {
    width: box.width,
    height: box.height,
    right: box.x + box.width,
    y: box.y + box.height / 2,
  }
}

test('Start ride turns it on: a larger SOS in the same place, on every screen; End ride, off', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page, null)
  await page.goto('/ride')
  const before = await middleOf(page)
  expect(before).toMatchObject({ width: 64, height: 44 })

  await page.getByRole('button', { name: 'Start ride' }).click()
  await expect(page.getByText(/^Riding · only safety alerts until \d\d:\d\d$/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start ride' })).toHaveCount(0)
  expect(await middleOf(page)).toEqual({ ...before, width: 96, height: 60 })

  // Opened anew, and on another screen: still on.
  await page.goto('/settings')
  await expect.poll(() => middleOf(page)).toEqual({ ...before, width: 96, height: 60 })
  await expectSosOnScreen(page)

  await page.goto('/ride')
  await page.getByRole('button', { name: 'End ride' }).click()
  await expect(page.getByRole('button', { name: 'Start ride' })).toBeVisible()
  expect(await middleOf(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('a ride-out turns it on by itself; a change on another ride is said only after it', async ({
  page,
}) => {
  const { server, rides, realtime } = await start(page, null)
  await page.goto('/ride')
  await expect(page.getByRole('button', { name: 'Start ride' })).toBeVisible()
  await expect.poll(() => realtime.joins.length).toBeGreaterThan(0)
  await expect
    .poll(() => rides.calls.filter((call) => call.fn === 'my_ride_states').length)
    .toBeGreaterThan(0)

  // Its departure has come: the database starts riding mode and tells the open app.
  server.riding = ridingRow({ ride_out_id: TALSI.id, destination_name: 'Sigulda' })
  realtime.ridingChanged(RIDER.id)
  await expect(page.getByText('Ride-out: Sigulda')).toBeVisible()

  rides.rides[0].status = 'cancelled'
  realtime.rideChanged(RIDER.id)
  await page.waitForTimeout(1500)
  await expect(toast(page)).toHaveCount(0)

  server.riding = null
  realtime.ridingChanged(RIDER.id)
  await expect(toast(page)).toHaveText(/Ride-out cancelled: Talsi/)
})

test('it ends by itself when its time is up', async ({ page }) => {
  await start(page, ridingRow({ ends_at: new Date(Date.now() + 6000).toISOString() }))
  await page.goto('/ride')
  await expect(page.getByRole('button', { name: 'End ride' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start ride' })).toBeVisible({ timeout: 10_000 })
})

test('a joined rider reads when riding mode will start and end', async ({ page }) => {
  await start(page, null)
  await page.goto(`/ride/${TALSI.id}`)
  await expect(
    page.getByText(/^From \d\d:\d\d you'll be in riding mode until \d\d:\d\d/),
  ).toBeVisible()
})
