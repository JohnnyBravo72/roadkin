import { expect, test, type Page } from '@playwright/test'
import { mockCheckinServer } from './checkinsMock'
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
  await expect(card).toContainText('3 stops')
  await expect(card).toContainText('Beginner-friendly')
  await expect(card).toContainText('150 points')
  // A draft is never among them.
  await expect(page.getByText('Not yet')).toHaveCount(0)

  await card.click()
  await expect(page.getByRole('heading', { name: 'Lighthouses of the gulf' })).toBeVisible()
  await expect(page.getByText('Three lighthouses along the coast road.')).toBeVisible()
  await expect(page.getByText('3 stops')).toBeVisible()
  // Under the map only the first stop, before the quest is started (D90).
  const next = page.locator('.quest-next')
  await expect(next).toHaveCount(1)
  await expect(next).toContainText('Stop 1 of 3')
  await expect(next).toContainText('Daugavgrīva')
  await expect(next).toContainText('Your bike with the lighthouse')
  await expect(next).toContainText('By the river mouth')
  await expect(page.getByText('Saulkrasti')).toHaveCount(0)
  await expect(page.getByText('Salacgrīva')).toHaveCount(0)
  await expect(page.locator('.route-map__canvas canvas')).toBeVisible()
  // Starting a quest comes with quest runs (M10).
  await expect(page.getByRole('button', { name: /Start quest/ })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a quest without a route: its numbered marks, and directions to the next one', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await start(page, [coastQuest({ route_line: null, route_km: null, in_order: true })])
  await mockCheckinServer(page, { checkpoints: ['cp-1', 'cp-2', 'cp-3'], done: ['cp-1'] })
  await page.goto('/quests/q-coast')
  await expect(page.locator('.route-pin')).toHaveText(['1', '2', '3'])
  await expect(page.locator('.quest-next')).toContainText('Stop 2 of 3')
  const next = page.getByRole('link', { name: 'Directions' })
  await expect(next).toHaveAttribute('href', /57\.260000.*24\.390000|24\.390000.*57\.260000/)
  await expect(page.locator('.quest-card__facts')).not.toContainText('km')
  expect(errors).toEqual([])
})

test('distance from you: asked on a tap, worked out on the phone, nearest quest first', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  const gauja = coastQuest({
    id: 'q-gauja',
    title: { en: 'Castles of the Gauja' },
    quest_checkpoints: [
      {
        id: 'g-1',
        position: 1,
        name: { en: 'Sigulda' },
        photo_rule: { en: 'The castle' },
        lng: 24.86,
        lat: 57.154,
      },
    ],
  })
  await start(page, [coastQuest(), gauja])
  // Location isn't allowed yet: the list asks, and nothing is worked out until the rider taps.
  await page.goto('/quest/thematic')
  const cards = page.locator('.quest-card')
  await expect(cards).toHaveCount(2)
  await expect(cards.nth(0)).toContainText('Lighthouses of the gulf')
  await expect(page.getByText(/km from you/)).toHaveCount(0)

  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 57.15, longitude: 24.85, accuracy: 20 })
  await page.getByRole('button', { name: 'Use my location' }).click()
  await expect(page.getByText(/worked out on this phone and never sent/)).toBeVisible()
  // Nearest first: the Gauja quest starts under 1 km away, the coast one about 51 km.
  await expect(cards.nth(0)).toContainText('Castles of the Gauja')
  await expect(cards.nth(0)).toContainText('Less than 1 km from you')
  await expect(cards.nth(1)).toContainText('51 km from you')

  // On the quest's page, the next stop says how far it is, and the map numbers its pins.
  await cards.nth(1).click()
  await expect(page.locator('.quest-next')).toContainText('51 km from you')
  await expect(page.locator('.route-pin')).toHaveText(['1', '2', '3'])
  expect(errors).toEqual([])
})

test('a rider who keeps location off is told so and still sees the quests', async ({
  page,
  context,
}) => {
  await context.clearPermissions()
  await page.addInitScript(() => {
    // As a phone where RoadKin's location is off.
    navigator.geolocation.getCurrentPosition = (_ok, fail) =>
      fail?.({
        code: 1,
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
        message: '',
      } as GeolocationPositionError)
  })
  await start(page, [coastQuest()])
  await page.goto('/quest/thematic')
  await page.getByRole('button', { name: 'Use my location' }).click()
  await expect(
    page.getByText("Location is off for RoadKin in this phone's settings."),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: /Lighthouses of the gulf/ })).toBeVisible()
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

test("an admin's preview of a draft lists every stop, with nothing to check in at", async ({
  page,
  context,
}) => {
  await fakeOpenFreeMap(context)
  await start(page, [])
  await mockQuestsServer(page, [coastQuest({ status: 'draft' })], { admin: true })
  await page.goto('/quests/q-coast')
  await expect(page.getByText('A preview: riders see this quest only once')).toBeVisible()
  const stops = page.locator('.quest-checkpoint')
  await expect(stops).toHaveCount(3)
  await expect(stops.nth(2)).toContainText('Salacgrīva')
  await expect(page.locator('.quest-next')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Take photo' })).toHaveCount(0)
})

const CASTLES = coastQuest({
  id: 'q-castles',
  title: { en: 'Castles of Vidzeme', lv: 'Vidzemes pilis' },
  route_km: 146.2,
  points: 220,
  quest_themes: { name: { en: 'Castles', lv: 'Pilis' }, icon: 'flag' },
})
const COFFEE = coastQuest({
  id: 'q-coffee',
  kind: 'partner',
  title: { en: 'Coffee and curves', lv: 'Kafija un līkumi' },
  quest_themes: null,
  partners: { name: 'Viesu nams Ozoli' },
})

test('the Quest tab shows quests under way, the newest other one, and how many of each kind', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page, [coastQuest(), CASTLES, COFFEE])
  await mockCheckinServer(page, { checkpoints: ['cp-1', 'cp-2', 'cp-3'], done: ['cp-1'] })
  await page.goto('/quest')
  const way = page.locator('.quest-way')
  await expect(way).toHaveCount(1)
  await expect(way).toContainText('Lighthouses of the gulf')
  await expect(way).toContainText('1 of 3 done')
  await expect(way).toHaveAttribute('href', /\/quests\/q-coast$/)
  // Not the one under way.
  const hero = page.locator('.quest-hero')
  await expect(hero).toContainText('New quest · Castles')
  await expect(hero).toContainText('Castles of Vidzeme')
  await expect(hero).toContainText('146.2 km')
  await expect(page.locator('.quest-tile')).toHaveText([
    /Thematic\s*2 quests/,
    /Partners\s*1 quest/,
  ])
  expect(errors).toEqual([])
})

test('the Quest tab without any quest still opens its lists, which say so kindly', async ({
  page,
}) => {
  await start(page, [])
  await page.goto('/quest')
  await expect(page.locator('.quest-hero')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Under way' })).toHaveCount(0)
  await page.locator('.quest-tile').first().click()
  await expect(page.locator('.empty-state')).toHaveText('No quests here yet.')
})

for (const lang of LANGUAGE_CODES) {
  test(`the Quest tab, a list and a quest and a quest fit a phone (${lang})`, async ({
    page,
    context,
  }, testInfo) => {
    await fakeOpenFreeMap(context)
    await start(page, [coastQuest(), COFFEE], lang)
    await mockCheckinServer(page, { checkpoints: ['cp-1', 'cp-2', 'cp-3'], done: ['cp-1'] })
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
    await expect(page.locator('.quest-way')).toHaveCount(1)
    await expect(page.locator('.quest-hero:not(.is-loading)')).toHaveCount(1)
    await fits('tab')
    await page.goto('/quest/thematic')
    await expect(page.locator('.quest-card')).toHaveCount(1)
    await fits('list')
    await page.goto('/quests/q-coast')
    await expect(page.locator('.quest-next')).toHaveCount(1)
    await fits('quest')
  })
}
