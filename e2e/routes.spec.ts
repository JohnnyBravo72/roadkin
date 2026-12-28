import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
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
import { mockPitstop, mockTop } from './pitstopMock'
import { mockProfileServer } from './profileMock'
import { mockRideOutServer } from './rideOutMock'
import { mockRoutes, routeRow, type RouteRow } from './routesMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * The route library in the app (M12 task 4, part 1; RK-044, RK-045, RK-051, RK-130, D57): the list
 * with its filters and a route's page for everyone (D32); Save, Saved routes, Post as a ride-out
 * and Challenge friends for a signed-in rider; Top › Routes. Nothing about time or speed (RK-150).
 */
test.use({ reducedMotion: 'reduce' })

const COAST = '00000000-0000-4000-8000-0000000000a1'
const CASTLES = '00000000-0000-4000-8000-0000000000a2'
const DRAFT = '00000000-0000-4000-8000-0000000000a3'
const QUEST = '00000000-0000-4000-8000-0000000000b1'

const ROUTES: RouteRow[] = [
  routeRow({
    id: COAST,
    learner_friendly: true,
    kinds: ['coast', 'forest'],
    quest: { id: QUEST, status: 'published', title: { en: 'Lighthouses', lv: 'Bākas' } },
  }),
  routeRow({
    id: CASTLES,
    title: { en: 'Castles of the Gauja', lv: 'Gaujas pilis' },
    summary: { en: 'Three castles and a ferry.', lv: 'Trīs pilis un prāmis.' },
    kinds: ['castles', 'twisties'],
    surface: 'some_gravel',
    route_km: 112.4,
    start_town: 'Sigulda',
    start_near: true,
  }),
  routeRow({ id: DRAFT, title: { en: 'Draft', lv: 'Melnraksts' }, status: 'draft' }),
]

const titles = (page: Page) => page.locator('.route-card__title')

async function signedIn(page: Page, lang = 'en') {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  // The Ride tab lists the rider's own ride-outs: none here.
  await mockRideOutServer(page)
}

test('a visitor finds the library from Ride, filters it, and sees no Save', async ({ page }) => {
  const errors = collectErrors(page)
  await startInLanguage(page, 'en')
  const server = await mockRoutes(page, ROUTES)
  await page.goto('/ride')
  await page.getByRole('link', { name: /^Route library/ }).click()
  await expect(page.getByRole('heading', { name: 'Route library', level: 1 })).toBeVisible()
  // Published ones only, and the app asks for them itself (an admin may read drafts too).
  await expect(titles(page)).toHaveText(['Coast north of Riga', 'Castles of the Gauja'])
  expect(server.routeQueries.every((q) => q.includes('status=eq.published'))).toBe(true)
  const castles = page.locator('.route-card').filter({ hasText: 'Castles of the Gauja' })
  await expect(castles).toContainText('112.4 km · Some gravel')
  await expect(castles).toContainText('Starts near Sigulda')
  await expect(page.locator('.route-card').first()).toContainText('Learner-friendly')
  // The outline is drawn on the card itself: no map tiles in the list.
  await expect(page.locator('.route-sketch path')).toHaveCount(2)

  await page.getByRole('button', { name: 'Castles', exact: true }).click()
  await expect(titles(page)).toHaveText(['Castles of the Gauja'])
  await page.getByRole('button', { name: 'Learner-friendly' }).click()
  await expect(titles(page)).toHaveText(['Coast north of Riga'])
  await page.getByRole('button', { name: 'Abroad' }).click()
  await expect(page.getByText('No routes of this kind yet.')).toBeVisible()
  await page.getByRole('button', { name: 'All', exact: true }).click()
  // A visitor can't save.
  await expect(page.getByRole('button', { name: /^Save / })).toHaveCount(0)
  // Never time or speed.
  await expect(page.locator('.route-cards')).not.toContainText(/km\/h|min\b|hours?\b/)
  expect(errors).toEqual([])
})

test("a route's page: the facts, Ride it to the start, the GPX file and a link to share", async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await startInLanguage(page, 'en')
  await mockRoutes(page, ROUTES)
  await page.goto(`/routes/${COAST}`)
  await expect(page.getByRole('heading', { name: 'Coast north of Riga' })).toBeVisible()
  await expect(page.getByText('Pine forest and the sea on your left.')).toBeVisible()
  await expect(page.locator('.quest-card__facts')).toContainText('30.6 km')
  await expect(page.locator('.quest-card__facts')).toContainText('Starts in Rīga')
  await expect(page.getByRole('list', { name: 'Kind of road' }).getByRole('listitem')).toHaveText([
    'Coast',
    'Forest',
  ])
  await expect(page.locator('.route-map__canvas canvas')).toBeVisible()
  await expect(
    page.locator('.map-credit').getByRole('link', { name: '© OpenStreetMap contributors' }),
  ).toBeVisible()

  // Ride it: the phone's maps app, with directions to the start and nothing else.
  const ride = page.getByRole('link', { name: 'Ride it' })
  await expect(ride).toHaveAttribute('href', /56\.949000.*24\.105000|24\.105000.*56\.949000/)

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download GPX' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('roadkin-coast-north-of-riga.gpx')
  const gpx = await readFile((await file.path())!, 'utf8')
  expect(gpx).toContain('<name>Coast north of Riga</name>')
  expect(gpx.match(/<trkpt /g)).toHaveLength(3)

  // Signed out: Save and Post ask to sign in; the link can still be shared.
  await expect(page.getByText('Sign in to save routes and post them as ride-outs.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Challenge friends' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Copy link' }).click()
  await expect(page.getByText('Link copied.')).toBeVisible()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  expect(link).toBe(`${new URL(page.url()).origin}/?route=${COAST}`)

  // The link opens the route's page.
  await page.goto(`/?route=${COAST}`)
  await expect(page).toHaveURL(new RegExp(`/routes/${COAST}$`))
  await expect(page.getByRole('heading', { name: 'Coast north of Riga' })).toBeVisible()
  // A draft isn't there for a rider; a route gone from the library says so.
  await page.goto(`/routes/${DRAFT}`)
  await expect(page.getByText("This route isn't in the library any more.")).toBeVisible()
  expect(errors).toEqual([])
})

test('a rider saves a route, finds it on Home, posts it as a ride-out and challenges friends', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await signedIn(page)
  const server = await mockRoutes(page, ROUTES)
  await page.goto('/routes')
  await page.getByRole('button', { name: 'Save Castles of the Gauja' }).click()
  await expect(page.getByText("Saved. You'll find it on Home, under Saved routes.")).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save Castles of the Gauja' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(server.saved.map((s) => s.route_id)).toEqual([CASTLES])

  await page.goto('/')
  const row = page.getByRole('link', { name: /^Saved routes/ })
  await expect(row).toContainText('1')
  await row.click()
  await expect(page.getByRole('heading', { name: 'Saved routes', level: 1 })).toBeVisible()
  await expect(titles(page)).toHaveText(['Castles of the Gauja'])
  // Taken off, it stays on screen until the rider leaves, so a mistaken tap can be undone.
  await page.getByRole('button', { name: 'Save Castles of the Gauja' }).click()
  await expect(page.getByText('Taken off your saved routes.')).toBeVisible()
  expect(server.saved).toEqual([])
  await expect(titles(page)).toHaveText(['Castles of the Gauja'])

  // A failed save goes back.
  server.failSaves(true)
  await page.getByRole('button', { name: 'Save Castles of the Gauja' }).click()
  await expect(
    page.getByText("That didn't work. Check your connection and try again."),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save Castles of the Gauja' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  server.failSaves(false)

  // The page: Save, Post as a ride-out, and the quest's friend challenge.
  await page.goto(`/routes/${COAST}`)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(server.saved.map((s) => s.route_id)).toEqual([COAST])
  await expect(page.getByText('A quest runs on this route: Lighthouses.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Challenge friends' })).toHaveAttribute(
    'href',
    `/quests/${QUEST}/challenge`,
  )
  await page.getByRole('link', { name: 'Post as a ride-out' }).click()
  await expect(page).toHaveURL(/\/ride\/new\?destination=Coast(%20|\+)north(%20|\+)of(%20|\+)Riga$/)
  await expect(page.getByLabel('Destination')).toHaveValue('Coast north of Riga')

  // A route without a published quest has no challenge.
  await page.goto(`/routes/${CASTLES}`)
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Challenge friends' })).toHaveCount(0)
  // The deliberate failed save above answered 500.
  expect(errors.filter((error) => !error.includes('status of 500'))).toEqual([])
})

test('Pitstop › Top › Routes: the routes saved most in 30 days, never who saved', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await startInLanguage(page, 'en')
  await mockRoutes(page, ROUTES)
  // Pitstop's Services read partners too: none here.
  await mockPitstop(page)
  await mockTop(page, {
    routes: [
      { place: 1, route_id: COAST, title: ROUTES[0].title, saves: 3 },
      { place: 2, route_id: CASTLES, title: ROUTES[1].title, saves: 1 },
    ],
  })
  await page.goto('/pitstop')
  await page.getByRole('button', { name: 'Routes' }).click()
  await expect(page.locator('.podium__step')).toHaveCount(2)
  await page.getByRole('link', { name: 'See all' }).click()
  await expect(page.getByRole('heading', { name: 'Top routes', level: 1 })).toBeVisible()
  await expect(page.locator('.top-list .row-link__label')).toHaveText([
    'Coast north of Riga',
    'Castles of the Gauja',
  ])
  await expect(page.locator('.top-list .row-link__value')).toHaveText(['3 saves', '1 save'])
  await page.getByRole('link', { name: 'All routes' }).click()
  await expect(page).toHaveURL(/\/routes$/)
  await expect(titles(page)).toHaveText(['Coast north of Riga', 'Castles of the Gauja'])
  expect(errors).toEqual([])
})

test('Ride › Random opens a route of the length picked that the rider has not saved', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  const FOREST = '00000000-0000-4000-8000-0000000000a4'
  const LAKES = '00000000-0000-4000-8000-0000000000a5'
  const library = [
    ...ROUTES,
    routeRow({ id: FOREST, title: { en: 'Forest roads', lv: 'Meža ceļi' }, route_km: 52 }),
    routeRow({ id: LAKES, title: { en: 'Lakes of Latgale', lv: 'Latgales ezeri' }, route_km: 78 }),
  ]
  await signedIn(page)
  const server = await mockRoutes(page, library, { saved: [FOREST] })
  await page.goto('/ride')
  const random = page.getByRole('region', { name: 'Random route' })
  await expect(random.getByRole('button', { name: '40–80 km' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await random.getByRole('button', { name: 'Pick a route' }).click()
  // The only 40–80 km route not saved.
  await expect(page).toHaveURL(new RegExp(`/routes/${LAKES}$`))
  await expect(page.getByRole('heading', { name: 'Lakes of Latgale' })).toBeVisible()

  // With both saved, none is left; a draft never comes up.
  server.saved.push({ route_id: LAKES, saved_at: new Date().toISOString() })
  await page.goto('/ride')
  await random.getByRole('button', { name: 'Pick a route' }).click()
  await expect(random.getByRole('status')).toHaveText(
    "No route of that length that you haven't saved yet.",
  )
  await random.getByRole('button', { name: 'Over 150 km' }).click()
  await expect(random.getByRole('status')).toHaveCount(0)
  await random.getByRole('button', { name: 'Up to 40 km' }).click()
  await random.getByRole('button', { name: 'Pick a route' }).click()
  await expect(page).toHaveURL(new RegExp(`/routes/${COAST}$`))
  expect(errors).toEqual([])
})
for (const lang of LANGUAGE_CODES) {
  test(`the library and a route's page fit a phone (${lang})`, async ({
    page,
    context,
  }, testInfo) => {
    await fakeOpenFreeMap(context)
    await signedIn(page, lang)
    await mockRoutes(page, ROUTES, { saved: [COAST] })
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`), fullPage: true })
      await expectSosOnScreen(page)
    }
    await page.goto('/routes')
    await expect(
      page.getByRole('heading', { name: text(lang, 'routes.title'), level: 1 }),
    ).toBeVisible()
    await expect(titles(page)).toHaveCount(2)
    await fits('library')
    await page.goto(`/routes/${CASTLES}`)
    await expect(
      page.getByRole('heading', { name: ROUTES[1].title[lang] ?? ROUTES[1].title.en }),
    ).toBeVisible()
    await fits('route')
    await page.goto('/routes/saved')
    await expect(titles(page)).toHaveCount(1)
    await fits('saved')
    await page.goto('/ride')
    await expect(
      page.getByRole('heading', { name: text(lang, 'routes.random.title') }),
    ).toBeVisible()
    await fits('ride')
  })
}
