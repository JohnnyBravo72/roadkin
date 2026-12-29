import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectSosOnScreen,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
} from './helpers'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { mockPitstop } from './pitstopMock'
import { mockProfileServer } from './profileMock'
import { mockQuestsServer } from './questsMock'
import { mockRoadReports, type ReportRow } from './roadReportsMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Road reports on the Map tab (M12 task 6, RK-196, RK-197, RK-071): + Accident, which says 112
 * first, + Observation, others' reports with their age, Still there and Gone. Nobody sees who
 * reported, and there is no police or radar kind (D30).
 */
test.use({ storageState: { cookies: [], origins: [] } })

const HERE = { latitude: 57.0, longitude: 24.5, accuracy: 12 }

const gravel = (extra: Partial<ReportRow> = {}): ReportRow => {
  const when = new Date(Date.now() - 20 * 60_000).toISOString()
  return {
    id: 'r1',
    kind: 'observation',
    subtype: 'gravel',
    lat: 57,
    lng: 24.5,
    created_at: when,
    confirmed_at: when,
    mine: false,
    my_vote: null,
    ...extra,
  }
}

async function start(page: Page, reports: ReportRow[] = [], lang = 'en') {
  await page.context().grantPermissions(['geolocation'])
  await page.context().setGeolocation(HERE)
  await fakeOpenFreeMap(page.context())
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockPitstop(page)
  await mockQuestsServer(page, [])
  const server = await mockRoadReports(page, reports)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return server
}

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Add your report' })

test('an observation: one tap for what it is, and it is on the map; the reporter ends it with Gone', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const server = await start(page)
  await page.goto('/map')
  await page.getByRole('button', { name: 'Observation' }).click()
  await expect(sheet(page).getByText(/^Only when you have stopped/)).toBeVisible()
  // Nine hazards, and nothing about police or speed cameras.
  await expect(sheet(page).locator('.report-sheet__kinds button')).toHaveText([
    'Gravel',
    'Roadworks',
    'Oil',
    'Animals',
    'Pothole',
    'Water',
    'Obstacle',
    'Broken-down vehicle',
    'Poor visibility',
  ])
  await sheet(page).getByRole('button', { name: 'Gravel' }).click()
  await expect(page.getByText('Reported. Thank you: riders behind you see it now.')).toBeVisible()
  expect(server.calls).toEqual([
    {
      fn: 'report_road',
      body: { kind: 'observation', subtype: 'gravel', lat: 57, lng: 24.5, accuracy: 12 },
    },
  ])
  const pin = page.getByRole('button', { name: /^Gravel, 1 min/ })
  await pin.click()
  const card = page.getByRole('region', { name: 'Here' })
  await expect(card).toContainText('Gravel')
  await expect(card).toContainText(/Last seen 1 min/)
  await card.getByRole('button', { name: 'Gone' }).click()
  await expect(pin).toHaveCount(0)
  await expect(card).toHaveCount(0)
  expect(errors).toEqual([])
})

test("another rider's report: its age, Still there, and nothing about who", async ({ page }) => {
  const server = await start(page, [gravel()])
  await page.goto('/map')
  await page.getByRole('button', { name: /^Gravel, 20 min/ }).click()
  const card = page.getByRole('region', { name: 'Here' })
  await expect(card.getByRole('button', { name: 'Take off the map (staff)' })).toHaveCount(0)
  await card.getByRole('button', { name: 'Still there' }).click()
  await expect(page.getByText('Thank you. The map is more up to date.')).toBeVisible()
  await expect(card.getByRole('button', { name: 'Still there' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(server.calls).toEqual([
    { fn: 'vote_road_report', body: { report: 'r1', still_there: true } },
  ])
  // The layer goes off like any other.
  await page.getByRole('button', { name: 'Road reports' }).click()
  await expect(page.locator('.report-pin')).toHaveCount(0)
})

test('an accident says 112 first, that a report brings no help, and then reports it', async ({
  page,
}) => {
  const server = await start(page)
  await page.goto('/map')
  await page.getByRole('button', { name: 'Accident' }).click()
  await expect(sheet(page).getByText('Someone hurt? Call 112 first.')).toBeVisible()
  const call = sheet(page).getByRole('link', { name: 'Call 112' })
  await expect(call).toHaveAttribute('href', 'tel:112')
  await expect(sheet(page).getByText(/It brings no help/)).toBeVisible()
  const report = sheet(page).getByRole('button', { name: 'Report an accident here' })
  expect((await call.boundingBox())!.y).toBeLessThan((await report.boundingBox())!.y)
  // Opening it reports nothing yet.
  expect(server.calls).toEqual([])

  server.next = 'poor_accuracy'
  await report.click()
  await expect(sheet(page).getByRole('alert')).toContainText("doesn't know well enough")
  server.next = 'confirmed'
  await report.click()
  await expect(page.getByText(/^It was reported already/)).toBeVisible()
  expect(server.calls[1].body).toMatchObject({ kind: 'accident', subtype: null })
})

test('a new report by another rider shows within a minute', async ({ page }) => {
  await page.clock.install()
  const server = await start(page)
  await page.goto('/map')
  await expect(page.getByRole('button', { name: 'Show where I am' })).toBeVisible()
  await expect(page.locator('.report-pin')).toHaveCount(0)
  server.reports = [gravel()]
  await page.clock.runFor(61_000)
  await expect(page.locator('.report-pin')).toHaveCount(1)
})

test('a visitor is asked to sign in, and no report is read', async ({ page }) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(page.context())
  await page.addInitScript(() => localStorage.setItem('roadkin.guest', '1'))
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, 'en')
  await mockPitstop(page)
  await mockQuestsServer(page, [])
  await page.goto('/map')
  await expect(page.getByRole('button', { name: 'Road reports' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Accident' }).click()
  await expect(sheet(page).getByText(/^Sign in to see other riders' road reports/)).toBeVisible()
  expect(errors).toEqual([])
})

for (const lang of LANGUAGE_CODES) {
  test(`road reports fit a phone (${lang})`, async ({ page }, testInfo) => {
    // North of the middle, so the card doesn't cover the pin.
    await start(page, [gravel({ lat: 57.02 })], lang)
    await page.goto('/map')
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`) })
    }
    // Several tests drawing maps at once: the map itself can take longer than the usual 5 s.
    await expect(page.locator('.report-pin')).toBeVisible({ timeout: 20_000 })
    await expectSosOnScreen(page)
    await fits('reports')
    await page.locator('.report-pin').click()
    await expect(page.locator('.map-found__votes')).toBeVisible()
    await fits('report')
    await page.locator('.map-found .iconbtn').click()
    for (const kind of ['accident', 'observation'] as const) {
      await page
        .getByRole('button', { name: text(lang, `roadReports.${kind}`), exact: true })
        .click()
      await expect(page.getByText(text(lang, 'roadReports.stopped'))).toBeVisible()
      await fits(kind)
      await page.keyboard.press('Escape')
      await expect(page.locator('.sheet.is-open')).toHaveCount(0)
    }
  })
}

test("the report buttons never cover the map's credit, also with large text", async ({ page }) => {
  for (const lang of LANGUAGE_CODES) {
    await start(page, [], lang)
    for (const width of [300, 360, 390]) {
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/map')
      const credit = page.locator('.map-credit a')
      await expect(credit).toHaveCount(3)
      const buttons = await page.locator('.map-report__btn').all()
      expect(buttons).toHaveLength(2)
      for (const link of await credit.all()) {
        const words = (await link.boundingBox())!
        for (const button of buttons) {
          const box = (await button.boundingBox())!
          const apart =
            box.y + box.height <= words.y ||
            words.y + words.height <= box.y ||
            box.x + box.width <= words.x ||
            words.x + words.width <= box.x
          expect(apart, `${lang}, ${width} px: ${await link.textContent()}`).toBe(true)
        }
      }
    }
  }
})
