import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { collectErrors, startInLanguage, toastRegion } from './helpers'

/**
 * The December recording test page (M8 task 1): opened by five taps on the version in About,
 * records a made-up drive with an emulated GPS, sends the "still recording" signal every
 * 5 minutes, notes a reload, and reports times, gaps and distances without a position.
 */
const START = { latitude: 56.95, longitude: 24.1 }
const M_PER_DEG_LAT = 111_195

test.use({
  storageState: { cookies: [], origins: [] },
  reducedMotion: 'reduce',
  permissions: ['geolocation'],
  geolocation: START,
})

/** One reading a second, `metres` further north each, from `from` metres north of START. */
async function moveNorth(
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

test('the recording test page records, signals, survives a reload and reports no position', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  let signals = 0
  await page.route('**/auth/v1/health', (route) => {
    signals++
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"name":"GoTrue"}',
    })
  })
  await page.clock.install({ time: new Date('2026-12-12T10:00:00Z') })
  await startInLanguage(page, 'en')
  await page.goto('/settings/about')

  // Five taps on the version open it; it is linked from nowhere else.
  const version = page.locator('.info-row .num')
  for (let i = 0; i < 5; i++) await version.click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recording test')
  await expect(page.getByText('never a position')).toBeVisible()

  await page.getByRole('button', { name: 'Start recording' }).click()
  await expect(page.getByText('Recording since')).toBeVisible()
  // The first reading, at the start, before moving.
  await expect(page.locator('.rec-test__live')).toContainText('Readings1')
  await moveNorth(page, context, 0, 20, 10)
  await expect(page.locator('.rec-test__live')).toContainText('0.20 km')

  // The signal goes every 5 minutes while recording (checked every 10 s). The clock stops just
  // past the check that sends it: the signal's 20 s time-out runs on the same fake clock, and the
  // clock gives the page only a moment between timers, so jumping further would time the request
  // out while it is still on its way through the route above (a flaky test under load).
  await page.clock.runFor(5 * 60_000 - 8_000)
  await expect.poll(() => signals).toBe(1)
  await expect(page.locator('.rec-test__live')).toContainText('1 sent')

  // A reload in the middle: the page says so and offers Resume.
  await page.reload()
  await expect(page.getByText('This recording was interrupted')).toBeVisible()
  await page.getByRole('button', { name: 'Resume recording' }).click()
  await moveNorth(page, context, 200, 20, 5)
  await page.getByRole('button', { name: 'Stop recording' }).click()

  const report = page.locator('.rec-test__report')
  await expect(report).toContainText('Distance: 0.30 km')
  await expect(report).toContainText('page opened again')
  await expect(report).toContainText('1 sent, 1 answered')
  await expect(report).toContainText(
    'Check 2, distance within 5 % of the reference app: enter the reference km',
  )
  await page.getByLabel('Reference app, km').fill('0,3')
  await expect(report).toContainText('Check 2, distance within 5 % of the reference app: PASS')
  // Times, gaps and distances only: no coordinate anywhere in the report.
  await expect(report).not.toContainText('56.9')
  await expect(report).not.toContainText('24.1')

  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByRole('button', { name: 'Copy report' }).click()
  await expect(toastRegion(page)).toHaveText('Report copied.')

  // Clear takes two taps and deletes the run from the phone.
  await page.getByRole('button', { name: 'Clear this run' }).click()
  await page.getByRole('button', { name: /Tap again/ }).click()
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('roadkin.recordingTest'))).toBeNull()
  expect(errors).toEqual([])
})
