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
import { mockProfileServer } from './profileMock'
import { coastQuest, mockQuestsServer, type QuestRow } from './questsMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * The Quest tab (M9 task 4, RK-139, RK-144): Take quest's two kinds, quest cards, and a quest's
 * page with its route and numbered checkpoints. Start quest comes with runs (M10).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

async function start(page: Page, quests: QuestRow[], lang = 'en') {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockQuestsServer(page, quests)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
}

test('a rider takes a thematic quest: its card, then its page with the route and checkpoints', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await start(page, [
    coastQuest(),
    coastQuest({ id: 'q-draft', status: 'draft', title: { en: 'Not yet' } }),
  ])
  await page.goto('/quest')
  await expect(page.getByText('Create own quest')).toBeVisible()
  await expect(page.getByText('Coming soon')).toBeVisible()
  await page.getByRole('link', { name: 'Thematic' }).click()

  const card = page.getByRole('link', { name: /Lighthouses of the gulf/ })
  await expect(card).toContainText('Coast')
  await expect(card).toContainText('82.4 km')
  await expect(card).toContainText('3 checkpoints')
  await expect(card).toContainText('Beginner-friendly')
  await expect(card).toContainText('150 points')
  // A draft is never among them.
  await expect(page.getByText('Not yet')).toHaveCount(0)

  await card.click()
  await expect(page.getByRole('heading', { name: 'Lighthouses of the gulf' })).toBeVisible()
  await expect(page.getByText('Three lighthouses along the coast road.')).toBeVisible()
  const checkpoints = page.locator('.quest-checkpoint')
  await expect(checkpoints).toHaveCount(3)
  await expect(checkpoints.nth(0)).toContainText('1')
  await expect(checkpoints.nth(0)).toContainText('Daugavgrīva')
  await expect(checkpoints.nth(0)).toContainText('Your bike with the lighthouse')
  await expect(checkpoints.nth(0)).toContainText('By the river mouth')
  await expect(page.locator('.route-map__canvas canvas')).toBeVisible()
  // Starting a quest comes with quest runs (M10).
  await expect(page.getByRole('button', { name: /Start quest/ })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('partners with no quests yet say so', async ({ page }) => {
  await start(page, [coastQuest()])
  await page.goto('/quest/partners')
  await expect(page.getByText('No quests here yet.')).toBeVisible()
})

test("a quest that isn't published can't be opened by a rider", async ({ page }) => {
  await start(page, [coastQuest({ status: 'draft' })])
  await page.goto('/quests/q-coast')
  await expect(page.getByText("This quest can't be opened.")).toBeVisible()
})

for (const lang of LANGUAGE_CODES) {
  test(`the Quest tab, a list and a quest fit a phone (${lang})`, async ({
    page,
    context,
  }, testInfo) => {
    await fakeOpenFreeMap(context)
    await start(page, [coastQuest()], lang)
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`) })
      await expectSosOnScreen(page)
    }
    await page.goto('/quest')
    await expect(
      page.getByRole('heading', { name: text(lang, 'screens.quest.take') }),
    ).toBeVisible()
    await fits('tab')
    await page.goto('/quest/thematic')
    await expect(page.locator('.quest-card')).toHaveCount(1)
    await fits('list')
    await page.goto('/quests/q-coast')
    await expect(page.locator('.quest-checkpoint')).toHaveCount(3)
    await fits('quest')
  })
}
