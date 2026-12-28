import { expect, test, type Page } from '@playwright/test'
import { mockBadgesServer } from './badgesMock'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { mockGoalsServer } from './goalsMock'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
} from './helpers'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { mockPointsServer } from './pointsMock'
import { mockProfileServer } from './profileMock'
import { mockRecordServer, type RideRow } from './recordMock'
import { mockRidingServer } from './ridingMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Rings, goals, the off-season pause and the year calendar (M8 task 6; RK-227, RK-228, RK-245; D47).
 * The rules behind them: supabase/tests/ride_goals.test.sql and rings.test.ts.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const ride = (id: number, day: string, km: number): RideRow => ({
  id: `00000000-0000-4000-9000-${String(id).padStart(12, '0')}`,
  started_at: `${day}T09:00:00Z`,
  ended_at: `${day}T11:00:00Z`,
  ended_by: 'rider',
  distance_m: km * 1000,
  moving_s: 5_400,
  unrecorded_s: 0,
  gaps: [],
  track_until: null,
  bikes: { manufacturer: 'Yamaha', model: 'MT-07' },
})
/** Today is Wednesday 30 December 2026. */
const HISTORY = [
  ride(1, '2026-12-29', 60),
  ride(2, '2026-12-28', 30),
  ride(3, '2026-12-28', 52.5),
  ride(4, '2026-12-22', 20),
  ride(5, '2026-07-04', 260),
]

async function start(page: Page, lang = 'en') {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  await mockPointsServer(page)
  await mockBadgesServer(page)
  await fakeOpenFreeMap(page.context())
  const record = await mockRecordServer(page, await mockRidingServer(page, null))
  record.history = [...HISTORY]
  const goals = await mockGoalsServer(page, record)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await page.clock.setFixedTime(new Date('2026-12-30T10:00:00Z'))
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return { record, goals }
}

const riding = (page: Page) => page.getByRole('region', { name: 'Riding' })
const fills = (page: Page) => riding(page).locator('.rings__fill')

test('no goals: what was ridden, and a way to set some; then two rings, and a past week without', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const { goals } = await start(page)
  await page.goto('/progress')
  await expect(riding(page)).toContainText('This week')
  await expect(riding(page)).toContainText('142.5 km')
  await expect(riding(page).locator('.rings__art')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Day', exact: true })).toHaveCount(0)

  await page.getByRole('link', { name: 'Set your own goals' }).click()
  await page.getByRole('textbox', { name: 'Distance a week' }).fill('0')
  await page.getByRole('button', { name: 'Save goals' }).click()
  await expect(page.getByRole('alert')).toContainText('from 1 to 2,000')
  await page.getByRole('textbox', { name: 'Distance a week' }).fill('200')
  await page.getByRole('button', { name: '3', exact: true }).click()
  await page.getByRole('button', { name: 'Save goals' }).click()
  await expect
    .poll(() => goals.saves)
    .toEqual([{ week_km: 200, week_days: 3, day_km: null, paused: false, paused_until: null }])

  await expect(riding(page)).toContainText('142.5 of 200 km')
  await expect(riding(page)).toContainText('2 of 3')
  await expect(fills(page)).toHaveCount(2)

  // A past week: what was ridden, and nothing about a goal.
  await riding(page).getByRole('button', { name: 'Before' }).first().click()
  await expect(riding(page)).toContainText('21 December – 27 December')
  await expect(riding(page).locator('.rings__numbers')).toHaveText('Distance20.0 kmRide days1')
  await expect(riding(page).locator('.rings__art')).toHaveCount(0)
  await expect(riding(page)).not.toContainText(/missed|fail/i)

  await page.getByRole('button', { name: 'Month', exact: true }).click()
  await expect(riding(page)).toContainText('162.5 of 890 km')
  await expect(riding(page)).not.toContainText(/\/h|speed/i)
  expect(errors).toEqual([])
})

test('a full ring stays full; a daily goal adds Day; paused, the rings are empty and say so', async ({
  page,
}) => {
  const { goals } = await start(page)
  goals.goals = { week_km: 100, week_days: 2, day_km: 40, paused: false, paused_until: null }
  await page.goto('/progress')
  await expect(riding(page)).toContainText('142.5 of 100 km')
  await expect(fills(page).first()).toHaveAttribute('stroke-dasharray', '100 200')
  await page.getByRole('button', { name: 'Day', exact: true }).click()
  await expect(riding(page)).toContainText('0.0 of 40 km')

  await page.getByRole('link', { name: 'Edit goals' }).click()
  await page.getByRole('switch', { name: 'Pause my goals' }).click()
  await page.getByLabel('Last day of the pause').fill('2027-04-01')
  await page.getByRole('button', { name: 'Save goals' }).click()
  await expect(riding(page)).toContainText('Your goals are paused. Last day: 1 April.')
  await expect(riding(page).locator('.rings__track')).toHaveCount(2)
  await expect(fills(page)).toHaveCount(0)
  await expect(riding(page)).toContainText('142.5 km')
  expect(goals.saves.at(-1)).toMatchObject({
    week_km: 100,
    paused: true,
    paused_until: '2027-04-01',
  })
})

test('the year calendar: a month opens its days and their rides, and Back leaves the ride', async ({
  page,
}) => {
  await start(page)
  await page.goto('/progress')
  await expect(page.locator('.year__days i')).toHaveCount(365)
  await expect(page.locator('.year__days i[data-km="4"]')).toHaveCount(1)
  const december = page.getByRole('button', { name: /^December 2026: 162\.5 km, 3 ride days$/ })
  await expect(page.getByRole('button', { name: /^May 2026/ })).toBeDisabled()
  await december.click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('heading', { level: 3 })).toHaveText([
    /29 Dec.*60\.0 km/,
    /28 Dec.*82\.5 km/,
    /22 Dec.*20\.0 km/,
  ])
  await expect(sheet.getByRole('link')).toHaveCount(4)
  await expect(sheet.getByRole('link').first()).toContainText('Yamaha MT-07')
  await expect(sheet).not.toContainText(/\d:\d\d|\/h/)
  await sheet.getByRole('link').first().click()
  await expect(page.locator('.record__km')).toHaveText('60.0 km')
  await page.goBack()
  await expect(december).toBeVisible()
})

test('nobody without Record sees any of it', async ({ page }) => {
  const { record } = await start(page)
  record.open = false
  await page.goto('/progress')
  await expect(page.getByRole('heading', { name: 'Awards', exact: true })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect(riding(page)).toHaveCount(0)
})

for (const lang of LANGUAGE_CODES) {
  test(`rings and calendar fit the phone (${lang})`, async ({ page }, testInfo) => {
    const { goals } = await start(page, lang)
    goals.goals = { week_km: 200, week_days: 3, day_km: 40, paused: false, paused_until: null }
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`), fullPage: true })
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
    }
    await page.goto('/progress')
    await expect(page.locator('.rings__fill')).toHaveCount(2)
    await expect(page.locator('.year__days i[data-km="4"]')).toHaveCount(1)
    await fits('1-progress')
    await page.locator('.year__month').last().click()
    await expect(page.getByRole('dialog').getByRole('link').last()).toContainText('Yamaha')
    await fits('2-month')
    goals.goals = { ...goals.goals, paused: true, paused_until: '2027-04-01' }
    await page.goto('/progress/goals')
    await expect(page.getByText(text(lang, 'goals.form.untilNote'))).toBeVisible()
    await fits('3-goals')
  })
}
