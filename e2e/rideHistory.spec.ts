import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { collectErrors, startInLanguage } from './helpers'
import { mockKinServer } from './kinMock'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { mockProfileServer } from './profileMock'
import { mockRecordServer, type RideRow } from './recordMock'
import { mockRideOutServer } from './rideOutMock'
import { mockRidingServer } from './ridingMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Ride history, a recorded ride's page and Settings › Ride and recording (M8 task 3, part 2; RK-109,
 * RK-110, RK-174, RK-213). The recording itself: record.spec.ts.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const at = (iso: string) => Date.parse(iso) / 1000
const row = (id: number, extra: Partial<RideRow> = {}): RideRow => ({
  id: `00000000-0000-4000-9000-${String(id).padStart(12, '0')}`,
  started_at: '2026-12-20T09:00:00Z',
  ended_at: '2026-12-20T10:30:00Z',
  ended_by: 'rider',
  distance_m: 42_300,
  moving_s: 4_500,
  unrecorded_s: 360,
  gaps: [[at('2026-12-20T09:30:00Z'), at('2026-12-20T09:36:00Z')]],
  track_until: '2027-01-19T10:30:00Z',
  bikes: { manufacturer: 'Yamaha', model: 'MT-07' },
  ...extra,
})
/** An earlier month, its map already gone; and one that stopped by itself. */
const OLD = row(2, {
  started_at: '2026-10-03T09:00:00Z',
  ended_at: '2026-10-03T11:00:00Z',
  ended_by: 'standing',
  distance_m: 100_000,
  gaps: null,
  track_until: null,
  bikes: null,
})

async function start(page: Page, history: RideRow[]) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  await mockKinServer(page, {})
  await mockRideOutServer(page, { rides: [] })
  await fakeOpenFreeMap(page.context())
  const server = await mockRecordServer(page, await mockRidingServer(page, null))
  server.history = history
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await page.clock.setFixedTime(new Date('2026-12-28T10:00:00Z'))
  await startInLanguage(page, 'en')
  await startSignedIn(page)
  return server
}

test('the Ride tab adds up the month and the year; the list and a ride with its map; Delete', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const server = await start(page, [row(1), OLD])
  await page.goto('/ride')
  const mine = page.getByRole('region', { name: 'Your km' })
  await expect(mine).toContainText('This month42.3 km')
  await expect(mine).toContainText('This year142.3 km')
  await mine.getByRole('link', { name: 'Your rides' }).click()

  const rides = page.locator('.ride-row')
  await expect(rides).toHaveCount(2)
  await expect(rides.first()).toContainText('42.3 km')
  await expect(rides.first()).toContainText('1 h 15 min · Yamaha MT-07 · Not recorded: 6 min')
  await expect(rides.last()).toContainText('It stopped by itself.')
  await rides.first().click()

  await expect(page.locator('.route-map__canvas')).toHaveAttribute('aria-busy', 'false')
  await expect(page.getByText(/Where the line breaks, nothing was recorded\./)).toBeVisible()
  await expect(page.getByText('Not recorded: 6 min')).toBeVisible()
  // No speed, nor an average (RK-150).
  await expect(page.locator('.screen')).not.toContainText(/\/h|speed/i)

  await page.getByRole('button', { name: 'Delete ride' }).click()
  expect(server.discarded).toEqual([])
  await page.getByRole('button', { name: 'Tap again to delete this ride' }).click()
  await expect(rides).toHaveCount(1)

  // Its map is gone, the totals stay.
  await rides.first().click()
  await expect(page.getByText('The map is kept for 30 days. The totals stay.')).toBeVisible()
  await expect(page.locator('.record__km')).toHaveText('100.0 km')
  await expect(page.getByText('Not recorded', { exact: true })).toBeVisible()
  await expect(page.locator('.route-map')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a long history comes a page at a time', async ({ page }) => {
  const many = Array.from({ length: 45 }, (_, i) =>
    row(i + 1, { started_at: new Date(Date.UTC(2026, 11, 20) - i * 86_400_000).toISOString() }),
  )
  await start(page, many)
  await page.goto('/ride/history')
  await expect(page.locator('.ride-row')).toHaveCount(30)
  await page.getByRole('button', { name: 'Show more' }).click()
  await expect(page.locator('.ride-row')).toHaveCount(45)
  await expect(page.getByRole('button', { name: 'Show more' })).toHaveCount(0)
})

test('nobody without Record sees any of it; the settings are kept on the phone', async ({
  page,
}) => {
  const server = await start(page, [])
  server.open = false
  await page.goto('/settings')
  await expect(page.getByRole('link', { name: 'Notifications' })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect(page.getByRole('link', { name: 'Ride and recording' })).toHaveCount(0)

  server.open = true
  await page.goto('/settings')
  await page.getByRole('link', { name: 'Ride and recording' }).click()
  await expect(page.getByRole('radio', { name: /30 min/ })).toBeChecked()
  await page.getByRole('radio', { name: /60 min/ }).check({ force: true })
  await page.getByRole('switch', { name: 'Auto-pause when stopped' }).click()
  await page.reload()
  await expect(page.getByRole('radio', { name: /60 min/ })).toBeChecked()
  await expect(page.getByRole('switch', { name: 'Auto-pause when stopped' })).not.toBeChecked()

  await page.goto('/ride/history')
  await expect(page.getByText(/No recorded rides yet/)).toBeVisible()
})
