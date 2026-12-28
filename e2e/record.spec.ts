import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { collectErrors, sosButton, startInLanguage } from './helpers'
import { bike, mockGarageServer, serviceItem } from './garageMock'
import { mockKinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockRecordServer } from './recordMock'
import { mockRideOutServer } from './rideOutMock'
import { mockRidingServer } from './ridingMock'
import {
  authError,
  expireSession,
  mockSupabaseAuth,
  RIDER,
  SESSION_STORAGE_KEY,
  startSignedIn,
} from './supabaseMock'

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
  const auth = await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  await mockKinServer(page, {})
  await mockRideOutServer(page, { rides: [] })
  const riding = await mockRidingServer(page, null)
  const server = await mockRecordServer(page, riding)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await page.clock.install({ time: new Date('2026-12-28T10:00:00Z') })
  await startInLanguage(page, language)
  await startSignedIn(page)
  return Object.assign(server, { auth })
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
  await expect(page.getByText(/stopped by itself after 30 min without/)).toBeVisible()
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

// ---------- signing out with rides not sent yet (D94) ----------

/** Rides in this phone's storage, whoever they belong to. */
const kept = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const request = indexedDB.open('roadkin.rides', 1)
        request.onerror = () => reject(new Error('indexedDB'))
        request.onsuccess = () => {
          const count = request.result.transaction('rides').objectStore('rides').count()
          count.onsuccess = () => {
            request.result.close()
            resolve(count.result)
          }
        }
      }),
  )

/** A saved ride that couldn't be sent. */
async function leaveOneUnsent(page: Page, context: BrowserContext, server: { reachable: boolean }) {
  await startRecording(page)
  await ride(page, context, 0, 20, 30)
  server.reachable = false
  await stop(page)
  await page.getByRole('button', { name: 'Save ride' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ride kept on this phone')
}

/** Signed out without choosing to: the server no longer accepts this session. */
async function endSession(page: Page, auth: Awaited<ReturnType<typeof mockSupabaseAuth>>) {
  auth.answer('token:refresh_token', authError(400, 'refresh_token_not_found'))
  await expireSession(page)
  await page.clock.runFor(35_000)
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), SESSION_STORAGE_KEY))
    .toBeNull()
}

test('Sign out sends the rides first, and says nothing if that works', async ({
  page,
  context,
}) => {
  const server = await start(page)
  await leaveOneUnsent(page, context, server)
  await page.goto('/settings/account')
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
  await expect.poll(() => kept(page)).toBe(1)
  server.reachable = true
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page).toHaveURL(/sign-in/)
  expect(server.finished).toHaveLength(1)
  expect(await kept(page)).toBe(0)
})

test("Sign out with a ride that can't be sent: a warning, stay or delete", async ({
  page,
  context,
}) => {
  const server = await start(page)
  await leaveOneUnsent(page, context, server)
  await page.goto('/settings/account')
  const signOut = page.getByRole('button', { name: 'Sign out', exact: true })
  await signOut.click()
  await expect(
    page.getByText("1 ride hasn't been sent yet. If you sign out now, it will be deleted."),
  ).toBeVisible()
  const sheet = page.getByRole('dialog')
  await expect(sheet.locator('.btn').first()).toHaveText('Stay signed in')
  await expect(sheet.locator('.btn-primary')).toHaveText('Stay signed in')
  await sheet.getByRole('button', { name: 'Stay signed in' }).click()
  await expect(page.locator('.sheet.is-open')).toHaveCount(0)
  await expect(signOut).toBeVisible()
  expect(await kept(page)).toBe(1)

  await signOut.click()
  await page.getByRole('button', { name: 'Sign out and delete' }).click()
  await expect(page).toHaveURL(/sign-in/)
  await expect.poll(() => kept(page)).toBe(0)
  expect(server.finished).toEqual([])
})

test('the session ends by itself: the ride waits for its rider, unseen and unsent by another', async ({
  page,
  context,
}) => {
  const server = await start(page)
  await leaveOneUnsent(page, context, server)
  server.reachable = true
  await endSession(page, server.auth)
  expect(await kept(page)).toBe(1)

  // Another rider signs in on this phone.
  const other = '00000000-0000-4000-8000-0000000000b2'
  await page.evaluate(
    ([key, id]) => {
      const part = (value: unknown) => btoa(JSON.stringify(value)).replace(/=+$/, '')
      const exp = Math.floor(Date.now() / 1000) + 3600
      const claims = { sub: id, role: 'authenticated', aud: 'authenticated', exp }
      localStorage.setItem(
        key,
        JSON.stringify({
          access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part(claims)}.made-up`,
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: exp,
          refresh_token: 'other',
          user: {
            id,
            email: 'other@road.lv',
            app_metadata: {},
            // As the app's, or it would save it and the mock would answer with RIDER's account.
            user_metadata: { language: 'en' },
            aud: 'authenticated',
          },
        }),
      )
    },
    [SESSION_STORAGE_KEY, other] as const,
  )
  await page.goto('/ride')
  await expect(page.getByRole('button', { name: 'Start ride' })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect(page.getByText(/waiting on this phone/)).toHaveCount(0)
  // Not even their own Sign out touches it, and it asks nothing about a ride that isn't theirs.
  await page.goto('/settings/account')
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page).toHaveURL(/sign-in/)
  expect(await kept(page)).toBe(1)
  expect(server.finished).toEqual([])

  // The rider is back (startSignedIn puts their session back on a new load).
  await page.goto('/ride')
  await expect.poll(() => server.finished.length).toBe(1)
  expect(server.finished[0].by).toBe(RIDER.id)
  await expect.poll(() => kept(page)).toBe(0)
})

test('a session that ends while recording: the ride so far is kept and goes on when they are back', async ({
  page,
  context,
}) => {
  const server = await start(page)
  await startRecording(page)
  await ride(page, context, 0, 20, 30)
  await endSession(page, server.auth)
  await expect(page.locator('.record')).toHaveCount(0)
  expect(await kept(page)).toBe(1)
  await page.goto('/ride')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recording')
  await expect(km(page)).toHaveText('0.6')
})

test('rides nobody came back for are deleted after 30 days, also with nobody signed in', async ({
  page,
  context,
}) => {
  const server = await start(page)
  await leaveOneUnsent(page, context, server)
  await endSession(page, server.auth)
  // Nobody signs in again: the start screens for someone signed out.
  await page.addInitScript((key) => localStorage.setItem(key, ''), SESSION_STORAGE_KEY)
  await page.clock.setSystemTime(new Date('2027-01-26T10:00:00Z'))
  await page.goto('/sign-in')
  await page.waitForLoadState('networkidle')
  expect(await kept(page)).toBe(1)
  await page.clock.setSystemTime(new Date('2027-01-28T10:00:00Z'))
  await page.goto('/sign-in')
  await expect.poll(() => kept(page)).toBe(0)
  expect(server.finished).toEqual([])
})

test('the odometer is asked for the bike that needs a reading, and never holds the ride up', async ({
  page,
}) => {
  await start(page)
  const old = bike('Africa Twin', { manufacturer: 'Honda', is_main: true })
  const fresh = bike('MT-07', { manufacturer: 'Yamaha' })
  const garage = await mockGarageServer(page, {
    bikes: [old, fresh],
    readings: [
      { bike_id: old.id, km: 15600, read_at: '2026-10-01T10:00:00Z' },
      { bike_id: fresh.id, km: 900, read_at: new Date().toISOString() },
    ],
    items: [
      serviceItem(old.id, 'oil', { last_done_km: 10000, interval_km: 6000 }),
      serviceItem(fresh.id, 'oil', { last_done_km: 100, interval_km: 6000 }),
    ],
  })
  await page.goto('/ride')
  await page.getByRole('button', { name: 'Start ride' }).click()
  const reading = page.getByRole('textbox', { name: 'What does the odometer say?' })
  await expect(reading).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeEnabled()
  await page.getByRole('button', { name: 'Yamaha MT-07' }).click()
  await expect(reading).toHaveCount(0)
  await page.getByRole('button', { name: 'Honda Africa Twin' }).click()
  await reading.fill('16 250')
  await page.getByRole('button', { name: 'Save reading' }).click()
  await expect(reading).toHaveCount(0)
  expect(garage.readings.at(-1)).toMatchObject({ bike_id: old.id, km: 16250 })
  await page.getByRole('button', { name: 'Start recording' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recording')
})
