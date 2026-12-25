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
import { mockBadgesServer } from './badgesMock'
import { mockPointsServer, type PointsRow } from './pointsMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Points on Progress and Awards (M10 task 3, RK-180, RK-181, RK-229): the level (D29) with a gold
 * bar to the next, the balance, this year's points and the history, and How points work (D27).
 * What earns points is the database's rule (supabase/tests/points.test.sql).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const HISTORY: PointsRow[] = [
  {
    id: 4,
    amount: 50,
    kind: 'badge',
    note: null,
    created_at: '2026-12-20T10:00:01Z',
    quest_title: null,
    badge_name: { en: 'First quest', lv: 'Pirmais uzdevums' },
  },
  {
    id: 3,
    amount: 150,
    kind: 'quest',
    note: null,
    created_at: '2026-12-20T10:00:00Z',
    quest_title: { en: 'Lighthouses of the gulf', lv: 'Līča bākas' },
  },
  {
    id: 2,
    amount: -50,
    kind: 'adjustment',
    note: 'Counted twice by mistake',
    created_at: '2026-12-12T10:00:00Z',
    quest_title: null,
  },
  {
    id: 1,
    amount: 260,
    kind: 'quest',
    note: null,
    created_at: '2026-11-02T10:00:00Z',
    quest_title: { en: 'Old town', lv: 'Vecrīga' },
  },
]

async function start(page: Page, lang = 'en', points = { balance: 360, earned: 360, season: 150 }) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  const server = await mockPointsServer(page, { ...points, history: HISTORY })
  await mockBadgesServer(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return server
}

test('Progress shows the level, the balance, this year and what the points were for', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page)
  await page.goto('/progress')
  await expect(page.getByText('Level 3')).toBeVisible()
  await expect(page.getByText('Corner Curious')).toBeVisible()
  await expect(page.getByText('360 of 600 points')).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Points to the next level' })).toHaveAttribute(
    'aria-valuenow',
    '20',
  )
  await expect(page.locator('.points-balance')).toContainText('360')
  await expect(page.getByText('150 this year')).toBeVisible()
  const rows = page.locator('.points-history__row')
  await expect(rows).toHaveCount(4)
  await expect(rows.nth(0)).toContainText('Badge: First quest')
  await expect(rows.nth(0)).toContainText('+50')
  await expect(rows.nth(1)).toContainText('Lighthouses of the gulf')
  await expect(rows.nth(1)).toContainText('+150')
  await expect(rows.nth(2)).toContainText('A correction')
  await expect(rows.nth(2)).toContainText('Counted twice by mistake')
  await expect(rows.nth(2)).toContainText('−50')
  // Badges (M11 task 1): e2e/badges.spec.ts.
  await expect(page.getByRole('heading', { name: 'Awards', exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'How points work' }).click()
  await expect(page.getByRole('heading', { name: 'How points work' })).toBeVisible()
  await expect(page.getByText('Points have no cash value.')).toBeVisible()
  await expect(
    page.getByText('At most 1 000 points a day. Nothing for km, speed, time or streaks.'),
  ).toBeVisible()
  expect(errors).toEqual([])
})

test('the top level has nothing beyond it', async ({ page }) => {
  await start(page, 'en', { balance: 6000, earned: 6200, season: 900 })
  await page.goto('/progress')
  await expect(page.getByText('RoadKin Legend')).toBeVisible()
  await expect(page.getByText('The top level')).toBeVisible()
})

test('a guest is asked to sign in', async ({ page }) => {
  await startInLanguage(page, 'en')
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await page.goto('/progress')
  await expect(page.getByText('Sign in to earn points on quests.')).toBeVisible()
})

for (const lang of LANGUAGE_CODES) {
  test(`points fit a phone (${lang})`, async ({ page }, testInfo) => {
    await start(page, lang)
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`), fullPage: true })
      await expectSosOnScreen(page)
    }
    await page.goto('/progress')
    await expect(page.getByText(text(lang, 'points.levels.3'))).toBeVisible()
    await fits('progress')
    await page.getByRole('link', { name: text(lang, 'points.rulesLink') }).click()
    await expect(
      page.getByRole('heading', { name: text(lang, 'points.rules.title') }),
    ).toBeVisible()
    await fits('rules')
  })
}
