import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { collectErrors, sosButton, startInLanguage } from './helpers'
import { mockKinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockRecordServer } from './recordMock'
import { mockRideOutServer } from './rideOutMock'
import { mockRidingServer } from './ridingMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Record (M8 task 3; D69, D93), with a made-up ride, an emulated GPS and clock: it carries on by
 * itself after a locked phone or a reload, never counts what it missed, isn't hurt by a missed
 * signal, and keeps the ride on the phone until the server has it.
 */
const START = { latitude: 56.95, longitude: 24.1 }
const M_PER_DEG_LAT = 111_195

test.use({
  storageState: { cookies: [], origins: [] },
  reducedMotion: 'reduce',
  permissions: ['geolocation'],
  geolocation: { ...START, accuracy: 5 },
})

/** One reading a second, `metres` further north each, from `from` metres north of START. */
async function ride(
  page: Page,
  context: BrowserContext,
  from: number,
  metres: number,
  steps: number,
) {
  for (let i = 1; i <= steps; i++) {
    await context.setGeolocation({
      latitude: START.latitude + (from + metres * i) / M_PER_DEG_LAT,
      longitude: START.longitude,
      accuracy: 5,
    })
    await page.clock.runFor(1000)
  }
}

/** The phone locks, or another app comes to the front; and back. */
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (value ? 'hidden' : 'visible'),
    })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)

async function start(page: Page, language = 'en') {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  await mockKinServer(page, {})
  await mockRideOutServer(page, { rides: [] })
  const riding = await mockRidingServer(page, null)
  const server = await mockRecordServer(page, riding)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await page.clock.install({ time: new Date('2026-12-28T10:00:00Z') })
  await startInLanguage(page, language)
  await startSignedIn(page)
  return server
}

async function startRecording(page: Page) {
  await page.goto('/ride')
  await page.getByRole('button', { name: 'Start ride' }).click()
  await page.getByRole('button', { name: 'Start recording' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recording')
}

const km = (page: Page) => page.locator('.record__km b')
const stopBar = (page: Page) => page.getByRole('button', { name: 'Hold to stop recording' })

/** The keyboard's way: a confirm step. The 2-second hold has its own test. */
async function stop(page: Page) {
  await stopBar(page).press('Enter')
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ride stopped')
}

test('a locked phone: it carries on by itself, and that part is shown and never counted', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  const server = await start(page)
  await startRecording(page)
  await expect.poll(() => server.started.length).toBe(1)
  await expect(page.locator('.tabbar')).not.toBeInViewport()
  await ride(page, context, 0, 20, 30)
  await expect(km(page)).toHaveText('0.6')

  await setHidden(page, true)
  await page.clock.runFor(5 * 60_000)
  // Unlocked 5 km further on: nothing to tap.
  await context.setGeolocation({
    latitude: START.latitude + 5000 / M_PER_DEG_LAT,
    longitude: START.longitude,
    accuracy: 5,
  })
  await setHidden(page, false)
  await page.clock.runFor(1000)
  await expect(page.getByText('Not recorded: 5 min')).toBeVisible()
  await ride(page, context, 5000, 20, 20)
  await expect(km(page)).toHaveText('1.0')
  // No speed anywhere (RK-150).
  await expect(page.locator('.record')).not.toContainText('/h')

  await stop(page)
  await page.getByRole('button', { name: 'Save ride' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ride saved')
  // The server's distance.
  await expect(km(page)).toHaveText('1.2')
  expect(server.finished).toHaveLength(1)
  const [saved] = server.finished
  expect(saved.segments).toHaveLength(2)
  expect(saved.gaps).toHaveLength(1)
  expect(saved.ended_by).toBe('rider')

  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('button', { name: 'Start ride' })).toBeVisible()
  expect(errors).toEqual([])
})

test('a reload or a closed app: the ride opens again and records by itself', async ({
  page,
  context,
}) => {
  const server = await start(page)
  await startRecording(page)
  await ride(page, context, 0, 20, 40)
  await page.goto('/ride')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recording')
  // At most the last seconds before the reload are lost, and they aren't guessed.
  await expect(km(page)).toHaveText(/^0\.[78]$/)
  await ride(page, context, 800, 20, 20)
  await expect(km(page)).toHaveText(/^1\.[12]$/)
  // One ride, not two.
  expect(server.started).toHaveLength(1)

  // On another screen it goes on, and the Ride tab leads back to it.
  await page.getByRole('button', { name: 'Back' }).click()
  await ride(page, context, 1200, 20, 10)
  await page.getByRole('link', { name: /Recording your ride/ }).click()
  await expect(km(page)).toHaveText(/^1\.[34]$/)
})

test('a "still recording" signal without an answer does no harm', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const server = await start(page)
  await startRecording(page)
  await expect.poll(() => server.started.length).toBe(1)
  server.signalsAnswered = false
  await ride(page, context, 0, 20, 30)
  await page.clock.runFor(4.6 * 60_000)
  await expect.poll(() => server.signals).toBe(1)
  // Recording goes on, nothing is said, and the next one comes sooner than in 5 minutes.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recording')
  await ride(page, context, 600, 20, 10)
  await expect(km(page)).toHaveText('0.8')
  server.signalsAnswered = true
  await page.clock.runFor(65_000)
  await expect.poll(() => server.signals).toBeGreaterThan(1)
  expect(errors).toEqual([])
})

test('without a network the ride stays on the phone, also after a reload, and is sent later', async ({
  page,
  context,
}) => {
  const server = await start(page)
  await startRecording(page)
  await ride(page, context, 0, 20, 30)
  server.reachable = false
  await stop(page)
  await page.getByRole('button', { name: 'Save ride' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ride kept on this phone')
  await expect(km(page)).toHaveText('0.6')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByText('1 ride is waiting on this phone to be sent.')).toBeVisible()

  server.reachable = true
  await page.goto('/ride')
  await expect.poll(() => server.finished.length).toBe(1)
  expect(server.finished[0].segments[0].length).toBeGreaterThan(20)
  await expect(page.getByText(/waiting on this phone/)).toHaveCount(0)
})

test('30 minutes without moving: asked first, then it ends by itself and is saved', async ({
  page,
  context,
}) => {
  const server = await start(page)
  await startRecording(page)
  await ride(page, context, 0, 20, 50)
  const stand = async (minutes: number) => {
    for (let i = 0; i < minutes; i++) {
      // A parked phone reports rarely, and the GPS wanders a metre or two.
      await context.setGeolocation({
        latitude: START.latitude + (1000 + (i % 2)) / M_PER_DEG_LAT,
        longitude: START.longitude,
        accuracy: 5,
      })
      await page.clock.runFor(60_000)
    }
  }
  await stand(29)
  await expect(page.getByText('Still riding?')).toBeVisible()
  await page.getByRole('button', { name: 'Keep recording' }).click()
  await expect(page.getByText('Still riding?')).toHaveCount(0)
  await stand(31)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ride saved')
  await expect(page.getByText(/stopped by itself after 30 minutes/)).toBeVisible()
  expect(server.finished).toHaveLength(1)
  expect(server.finished[0].ended_by).toBe('standing')
})

test('Stop: a 2-second hold far from SOS; too short a ride is kept going or discarded', async ({
  page,
  context,
}) => {
  const server = await start(page)
  await startRecording(page)
  await ride(page, context, 0, 20, 5)

  for (const [size, least] of [
    [{ width: 390, height: 844 }, 400],
    [{ width: 375, height: 667 }, 300],
    [{ width: 360, height: 640 }, 280],
  ] as const) {
    await page.setViewportSize(size)
    // The new size reaches the layout a frame or more later (CI measured the old one).
    await expect
      .poll(async () => {
        const at = (await stopBar(page).boundingBox())!
        return at.y + at.height <= size.height && at.y > size.height - 120
      })
      .toBe(true)
    const sos = (await sosButton(page).boundingBox())!
    const bar = (await stopBar(page).boundingBox())!
    expect(bar.y - (sos.y + sos.height)).toBeGreaterThanOrEqual(least)
    expect(bar.height).toBe(64)
    expect(bar.y + bar.height).toBeLessThanOrEqual(size.height)
  }

  const bar = (await stopBar(page).boundingBox())!
  await page.mouse.move(bar.x + bar.width / 2, bar.y + 30)
  // A bump does nothing but say how.
  await page.mouse.down()
  await page.clock.runFor(300)
  await page.mouse.up()
  await expect(page.getByText('Hold it for 2 seconds.')).toBeVisible()
  // A hold on Stop stops; it never opens SOS.
  await page.clock.runFor(4000)
  await page.mouse.down()
  await page.clock.runFor(2100)
  await page.mouse.up()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ride stopped')
  await expect(page.locator('.sheet.is-open')).toHaveCount(0)

  await expect(page.getByText(/too short to save/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save ride' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Keep recording' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recording')
  await stop(page)
  await page.getByRole('button', { name: 'Discard' }).click()
  expect(server.discarded).toEqual([])
  await page.getByRole('button', { name: 'Tap again to delete this ride' }).click()
  await expect(page.getByRole('button', { name: 'Start ride' })).toBeVisible()
  await expect.poll(() => server.discarded.length).toBe(1)
  expect(server.finished).toEqual([])
})

test('while Record is closed Start ride is as before; Just ride records nothing', async ({
  page,
}) => {
  const server = await start(page)
  server.open = false
  await page.goto('/ride')
  await page.getByRole('button', { name: 'Start ride' }).click()
  await expect(page.getByText(/^Riding · only safety alerts/)).toBeVisible()
  await page.getByRole('button', { name: 'End ride' }).click()

  server.open = true
  await page.goto('/ride')
  await expect(page.getByRole('button', { name: 'Start ride' })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: 'Start ride' }).click()
  await page.getByRole('button', { name: /Just ride/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start ride' }).click()
  await expect(page.getByText(/^Riding · only safety alerts/)).toBeVisible()
  expect(server.started).toEqual([])
})
