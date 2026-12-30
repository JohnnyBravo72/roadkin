import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { collectErrors, startInLanguage } from './helpers'
import { mockGarageServer } from './garageMock'
import { mockKinServer } from './kinMock'
import { mockPhoneRecorder, type FakePhone } from './phoneRecorderMock'
import { mockProfileServer } from './profileMock'
import { mockRecordServer } from './recordMock'
import { mockRideOutServer } from './rideOutMock'
import { mockRidingServer } from './ridingMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Record inside the Android app (N3): the phone's own recorder writes the ride, also with the phone
 * locked or the app closed, and the page counts what it wrote. A locked phone is no gap.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const OPENED = Date.UTC(2026, 11, 30, 10)
/** When this test's recording started: its seconds count from here. */
let began = OPENED

/** The phone's recorder hears a reading a second, at 20 m a second, whatever the page does. */
function rides(phone: FakePhone, fromS: number, toS: number, metresAt = (s: number) => s * 20) {
  for (let s = fromS; s <= toS; s++)
    phone.write(`P,${began + s * 1000},${(56.95 + metresAt(s) / 111_195).toFixed(6)},24.100000,5`)
}

const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (value ? 'hidden' : 'visible'),
    })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)

async function start(page: Page) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  await mockKinServer(page, {})
  await mockGarageServer(page)
  await mockRideOutServer(page, { rides: [] })
  const server = await mockRecordServer(page, await mockRidingServer(page, null))
  server.testersOnly = true
  const phone = await mockPhoneRecorder(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await page.clock.install({ time: new Date(OPENED) })
  await startInLanguage(page, 'en')
  await startSignedIn(page)
  return { server, phone }
}

async function openSheet(page: Page) {
  await page.goto('/ride')
  await page.getByRole('button', { name: 'Start ride' }).click()
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeVisible()
}

async function startRecording(page: Page, phone: FakePhone) {
  await openSheet(page)
  await page.getByRole('button', { name: 'Start recording' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recording')
  await expect.poll(() => phone.running).not.toBeNull()
  began = await page.evaluate(() => Date.now())
}

const km = (page: Page) => page.locator('.record__km b')
/** The page's clock at this second of the ride, and its next look at the recorder. */
async function at(page: Page, second: number) {
  await page.clock.setSystemTime(began + second * 1000)
  await page.clock.runFor(2500)
}

async function stop(page: Page) {
  await page.getByRole('button', { name: 'Hold to stop recording' }).press('Enter')
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ride stopped')
  // Its last lines.
  await page.clock.runFor(1000)
}

test('locked in a pocket, it records every km, and the ride saves without a gap', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const { server, phone } = await start(page)
  await startRecording(page, phone)
  expect(phone.starts[0]).toMatchObject({ stillMinutes: 30, quietly: false })
  await expect(page.getByText('switch its screen off')).toHaveCount(0)
  rides(phone, 1, 30)
  await at(page, 30)
  await expect(km(page)).toHaveText('0.6')

  await setHidden(page, true)
  rides(phone, 31, 600)
  await page.clock.setSystemTime(began + 600_000)
  await setHidden(page, false)
  await expect(km(page)).toHaveText('12.0')
  await expect(page.getByText('Not recorded')).toHaveCount(0)
  await expect(page.locator('.record')).not.toContainText('/h')

  await stop(page)
  expect(phone.running).toBeNull()
  await page.getByRole('button', { name: 'Save ride' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ride saved')
  const [saved] = server.finished
  expect(saved.segments).toHaveLength(1)
  expect(saved.gaps).toEqual([])
  expect(saved.ended_by).toBe('rider')
  // Nothing of it is left on the phone.
  await expect.poll(() => phone.files.size).toBe(0)
  expect(errors).toEqual([])
})

test('a closed app loses nothing, and one the phone shut down carries on with a gap', async ({
  page,
}) => {
  const { phone } = await start(page)
  await startRecording(page, phone)
  rides(phone, 1, 100)
  await at(page, 100)
  await expect(km(page)).toHaveText('2.0')

  // Closed, and the recorder goes on.
  await page.goto('about:blank')
  rides(phone, 101, 200)
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recording')
  await expect(km(page)).toHaveText('4.0')
  await expect(page.getByText('Not recorded')).toHaveCount(0)

  // An empty battery: what was written before stays, and it carries on without a question.
  await page.goto('about:blank')
  rides(phone, 201, 300)
  phone.running = null
  const before = phone.starts.length
  await page.clock.setSystemTime(began + 600_000)
  await page.goto('/ride')
  await expect(km(page)).toHaveText('6.0')
  await at(page, 600)
  await expect.poll(() => phone.starts.length).toBeGreaterThan(before)
  expect(phone.starts.at(-1)!.quietly).toBe(true)
  rides(phone, 604, 610)
  await at(page, 610)
  await expect(page.getByText('Not recorded: 5 min')).toBeVisible()
  await expect(page.getByText('Nothing was recorded then')).toBeVisible()
  await expect(km(page)).toHaveText('6.1')
})

test('the phone ends it after a long stop, locked, and it saves by itself', async ({ page }) => {
  const { server, phone } = await start(page)
  await startRecording(page, phone)
  await setHidden(page, true)
  rides(phone, 1, 100)
  rides(phone, 101, 1900, () => 2000)
  phone.write(`E,${began + 1_900_000},stoodStill`)
  phone.running = null
  await page.clock.setSystemTime(began + 5_000_000)
  await setHidden(page, false)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ride saved')
  await expect(page.getByText('after 30 min without moving')).toBeVisible()
  const [saved] = server.finished
  expect(saved.ended_by).toBe('standing')
  expect(saved.gaps).toEqual([])
  await expect.poll(() => phone.files.size).toBe(0)
})

test('Start ride asks for no holder, warns about battery saver, and says what stops it', async ({
  page,
}) => {
  const { phone } = await start(page)
  phone.saverStops = true
  phone.refuses = 'gpsOff'
  await openSheet(page)
  const sheet = page.getByRole('dialog')
  await expect(sheet).toContainText('Also with the phone locked, in your pocket.')
  for (const gone of ['mount', 'USB', 'screen stays on', 'charging'])
    await expect(sheet).not.toContainText(gone)
  await page.getByRole('button', { name: 'Start recording' }).click()
  await expect(page.getByText("With the screen off, this ride won't be recorded.")).toBeVisible()
  expect(phone.starts).toEqual([])
  await page.getByRole('button', { name: 'Start anyway' }).click()
  await expect(page.getByText('Location is off on this phone')).toBeVisible()

  // Turned on in the settings: it starts by itself.
  phone.refuses = null
  await page.clock.runFor(2500)
  await expect.poll(() => phone.running).not.toBeNull()
  await page.clock.runFor(2500)
  await expect(page.getByText('Location is off on this phone')).toHaveCount(0)
})

test('discarding deletes what the phone recorded and stops it', async ({ page }) => {
  const { phone } = await start(page)
  await startRecording(page, phone)
  rides(phone, 1, 60)
  await at(page, 60)
  await stop(page)
  await page.getByRole('button', { name: 'Discard' }).click()
  await page.getByRole('button', { name: 'Tap again to delete this ride' }).click()
  await expect.poll(() => phone.files.size).toBe(0)
  expect(phone.running).toBeNull()
})

test('on the web the tester list gets no Record', async ({ page }) => {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  await mockKinServer(page, {})
  await mockGarageServer(page)
  await mockRideOutServer(page, { rides: [] })
  const riding = await mockRidingServer(page, null)
  const server = await mockRecordServer(page, riding)
  server.testersOnly = true
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, 'en')
  await startSignedIn(page)
  const answered = page.waitForResponse(/record_open_to_me/)
  await page.goto('/ride')
  await answered
  await page.getByRole('button', { name: 'Start ride' }).click()
  await expect.poll(() => riding.riding).not.toBeNull()
  await expect(page.getByRole('button', { name: 'Start recording' })).toHaveCount(0)
})
