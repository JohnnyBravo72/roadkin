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
} from './helpers'
import { mockPitstop, mockTop } from './pitstopMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Pitstop › Top (M12 task 2, part 2; RK-194, D61): Quests by completions in 30 days for everyone,
 * Riders among the rider's friends this month when signed in. A place, a name and a count: never
 * km or time (RK-150).
 */
test.use({ reducedMotion: 'reduce' })

const QUESTS = [
  {
    place: 1,
    quest_id: 'q-coast',
    title: { en: 'Lighthouses of the gulf', lv: 'Līča bākas' },
    kind: 'thematic',
    completions: 5,
  },
  {
    place: 2,
    quest_id: 'q-castles',
    title: { en: 'Castles of Vidzeme', lv: 'Vidzemes pilis' },
    kind: 'thematic',
    completions: 1,
  },
]
const BIKERS = [
  { place: 1, rider_id: 'r-bruno', display_name: 'Bruno', avatar_path: null, quests: 2, me: false },
  { place: 1, rider_id: 'r-gints', display_name: 'Gints', avatar_path: null, quests: 2, me: false },
  {
    place: 3,
    rider_id: 'r-anna',
    display_name: 'Anna Ozola',
    avatar_path: null,
    quests: 1,
    me: true,
  },
]

const labels = (page: Page) => page.locator('.top-list .row-link__label')

test('a visitor sees the podium and Top quests by completions; Riders asks to sign in', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await startInLanguage(page, 'en')
  await mockPitstop(page)
  await mockTop(page, { quests: QUESTS })
  await page.goto('/pitstop')
  const step = page.locator('.podium__step')
  await expect(step).toHaveText([
    /Lighthouses of the gulf\s*5 times\s*1/,
    /Castles of Vidzeme\s*1 time\s*2/,
  ])
  await expect(step.first().getByRole('link')).toHaveAttribute('href', /\/quests\/q-coast$/)
  // The first stands in the middle, right of the second and higher.
  const [first, second] = [await step.nth(0).boundingBox(), await step.nth(1).boundingBox()]
  expect(first!.x).toBeGreaterThan(second!.x)
  expect(first!.height).toBeGreaterThan(second!.height)
  await expect(page.locator('.podium')).not.toContainText(/km|min|h\b/)
  await page.getByRole('button', { name: 'Riders' }).click()
  await expect(page.locator('.podium')).toHaveCount(0)
  await expect(page.getByText('Sign in to see how you and your friends')).toBeVisible()
  await page.getByRole('button', { name: 'Quests' }).click()
  await page.getByRole('link', { name: 'See all' }).click()
  await expect(page.getByRole('heading', { name: 'Top quests', level: 1 })).toBeVisible()
  await expect(page.locator('.top-list__place')).toHaveText(['1', '2'])
  await expect(labels(page)).toHaveText(['Lighthouses of the gulf', 'Castles of Vidzeme'])
  await expect(page.locator('.top-list .row-link__value')).toHaveText(['5 times', '1 time'])
  await expect(page.getByRole('link', { name: /Lighthouses of the gulf/ })).toHaveAttribute(
    'href',
    /\/quests\/q-coast$/,
  )
  // Never km or time.
  await expect(page.locator('.top-list')).not.toContainText(/km|min|h\b/)

  await page.goto('/pitstop/top/bikers')
  await expect(
    page.getByText('Sign in to see how you and your friends are doing this month.'),
  ).toBeVisible()
  await expect(page.locator('.top-list')).toHaveCount(0)
  expect(errors).toEqual([])
})

async function signedIn(page: Page, lang = 'en') {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
}

test('a rider sees themselves and friends by quests this month, ties sharing a place', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await signedIn(page)
  await mockTop(page, { bikers: BIKERS })
  await page.goto('/pitstop/top/bikers')
  await expect(page.getByRole('heading', { name: 'Top riders', level: 1 })).toBeVisible()
  await expect(
    page.getByText('Only friends who show you their quest progress are here.', { exact: false }),
  ).toBeVisible()
  await expect(page.locator('.top-list__place')).toHaveText(['1', '1', '3'])
  await expect(labels(page)).toHaveText(['Bruno', 'Gints', 'You'])
  await expect(page.locator('.top-list .row-link__value')).toHaveText([
    '2 quests',
    '2 quests',
    '1 quest',
  ])
  await expect(page.locator('.top-list__row--me')).toHaveCount(1)
  await expect(page.locator('.top-list')).not.toContainText(/km|min|h\b/)
  expect(errors).toEqual([])
})

test('empty Top lists say so', async ({ page }) => {
  await signedIn(page)
  await mockTop(page, {})
  await page.goto('/pitstop/top/quests')
  await expect(page.getByText('No quest has been completed in the last 30 days yet.')).toBeVisible()
  await page.goto('/pitstop/top/bikers')
  await expect(
    page.getByText('No quests completed this month by you or your friends yet.'),
  ).toBeVisible()
})

for (const lang of LANGUAGE_CODES) {
  test(`Top fits a phone (${lang})`, async ({ page }) => {
    await signedIn(page, lang)
    await mockPitstop(page)
    await mockTop(page, { quests: QUESTS, bikers: BIKERS })
    for (const path of ['/pitstop', '/pitstop/top/quests', '/pitstop/top/bikers']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await expectSosOnScreen(page)
    }
    await page.goto('/pitstop')
    await page
      .locator('.podium-card')
      .getByText(QUESTS[0]!.title.en)
      .or(page.getByText(QUESTS[0]!.title.lv))
      .first()
      .waitFor()
    await page.locator('.hub-section .chip').nth(2).click()
    await expect(page.locator('.podium__step')).toHaveCount(3)
    await expectWordsFit(page)
  })
}
