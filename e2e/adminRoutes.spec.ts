import { expect, test, type Page } from '@playwright/test'
import { mockAdminServer } from './adminMock'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { collectErrors, startInLanguage } from './helpers'
import { mockKinServer } from './kinMock'
import { mockModerationServer } from './moderationMock'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { expectNoMetadata, phonePhoto } from './phonePhoto'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Admin › Routes (M12 task 3, RK-051, RK-130): the route library's editor, and the quest editor
 * making routes too. What admins may do is the database's rule: supabase/tests/routes.test.sql.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

async function start(page: Page) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockKinServer(page, {})
  await mockModerationServer(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, 'en')
  await startSignedIn(page)
}

const gpx = (points: string) =>
  Buffer.from(`<?xml version="1.0"?><gpx version="1.1"><trk><trkseg>${points}</trkseg></trk></gpx>`)

const QUEST = {
  kind: 'thematic',
  theme_id: 't1',
  partner_id: null,
  summary: { en: 'Along the gulf', lv: 'Gar līci' },
  difficulty: 'easy',
  in_order: false,
  points: 100,
  available_from: null,
  available_until: null,
  cover_path: null,
  replaces: null,
  updated_at: '2026-12-26T10:00:00Z',
}

test('an admin adds a route, gives it a line and a cover, publishes, archives and puts it back', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  await page.goto('/admin')
  await page.getByRole('link', { name: 'Routes' }).click()
  await expect(page.getByText('No routes yet.')).toBeVisible()
  await expect(page.getByText(/Nothing about time or speed/)).toBeVisible()

  await page.getByRole('link', { name: 'Add route' }).click()
  await page.getByLabel('Title in English').fill('Coast north of Riga')
  await page.getByLabel('Title in Latvian').fill('Piekraste uz ziemeļiem no Rīgas')
  await page.getByRole('button', { name: 'Forest' }).click()
  await page.getByRole('button', { name: 'Coast' }).click()
  await page.getByRole('button', { name: 'Some gravel' }).click()
  await page.getByRole('switch', { name: 'Learner-friendly' }).check()
  await page.getByRole('button', { name: 'Save route' }).click()
  await expect(page.getByText('Route saved.')).toBeVisible()
  expect(server.routes).toMatchObject([
    {
      title: { en: 'Coast north of Riga', lv: 'Piekraste uz ziemeļiem no Rīgas' },
      // In the library's order, whatever order they were picked in.
      kinds: ['coast', 'forest'],
      surface: 'some_gravel',
      learner_friendly: true,
      quest_id: null,
    },
  ])
  const id = String(server.routes[0].id)
  // A new draft opens as itself, ready for its line and cover.
  await expect(page).toHaveURL(new RegExp(`/admin/routes/${id}$`))
  await expect(page.getByText('Draft', { exact: true })).toBeVisible()
  await expect(page.getByText('No line yet.')).toBeVisible()

  await page.getByRole('button', { name: 'Publish route' }).click()
  await page.getByRole('button', { name: 'Tap again to confirm' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    'A route needs its title in English and Latvian and a line before it is published.',
  )
  expect(server.routes[0].status).toBe('draft')

  let chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Add from a GPX file' }).click()
  await (
    await chooser
  ).setFiles({
    name: 'coast.gpx',
    mimeType: 'application/gpx+xml',
    buffer: gpx(
      '<trkpt lat="56.949" lon="24.105"/><trkpt lat="57.0" lon="24.2"/><trkpt lat="57.1" lon="24.3"/>',
    ),
  })
  await expect(page.getByText('Line saved.')).toBeVisible()
  expect(server.routes[0].route_line).toEqual([
    [24.105, 56.949],
    [24.2, 57.0],
    [24.3, 57.1],
  ])
  await expect(page.locator('.route-map__canvas canvas')).toBeVisible()
  await expect(page.getByText(/^20\.\d km$/)).toBeVisible()
  // The town it starts in comes from the line, as the database works it out.
  await expect(page.getByText(/^Draft · 20\.\d km · Starts in Rīga$/)).toBeVisible()

  chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Add cover' }).click()
  await (
    await chooser
  ).setFiles({ name: 'coast.jpg', mimeType: 'image/jpeg', buffer: await phonePhoto(page) })
  await expect(page.getByText('Cover saved.')).toBeVisible()
  const [coverPath, file] = [...server.media.entries()][0]
  expect(coverPath).toMatch(new RegExp(`^routes/${id}/[0-9]{13}\\.(webp|jpg)$`))
  expect(server.routes[0].cover_path).toBe(coverPath)
  expectNoMetadata(file.bytes)

  await page.getByRole('button', { name: 'Publish route' }).click()
  await page.getByRole('button', { name: 'Tap again to confirm' }).click()
  await expect(page.getByText('Route published.')).toBeVisible()
  expect(server.routes[0].status).toBe('published')
  // Riders may have saved it: only a draft is deleted.
  await expect(page.getByRole('button', { name: 'Delete draft' })).toHaveCount(0)
  // A published route's line may still change.
  await expect(page.getByRole('button', { name: 'Replace from a GPX file' })).toBeEnabled()

  await page.getByRole('button', { name: 'Archive route' }).click()
  await page.getByRole('button', { name: 'Tap again to confirm' }).click()
  await expect(page.getByText('Route archived.')).toBeVisible()
  expect(server.routes[0].status).toBe('archived')
  await page.getByRole('button', { name: 'Publish again' }).click()
  await page.getByRole('button', { name: 'Tap again to confirm' }).click()
  await expect(page.getByText('Route published.')).toBeVisible()
  expect(server.routes[0].status).toBe('published')

  await page.goto('/admin/routes')
  await expect(
    page.getByRole('link', { name: /Coast north of Riga.*Published · 20\.\d km/ }),
  ).toBeVisible()
  // The first Publish was refused by the database on purpose (no line yet): a 400.
  expect(errors.filter((error) => !error.includes('status of 400'))).toEqual([])
})

test('the quest editor makes a route from a quest, once; a quest runs on one route only', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  const id = '00000000-0000-4000-8000-0000000000e1'
  const noLine = '00000000-0000-4000-8000-0000000000e2'
  server.themes.push({
    id: 't1',
    slug: 'coast',
    name: { en: 'Coast', lv: 'Piekraste' },
    icon: 'wave',
    position: 0,
    status: 'published',
  })
  server.quests.push(
    {
      ...QUEST,
      id,
      title: { en: 'Lighthouses', lv: 'Bākas' },
      beginner_friendly: true,
      status: 'published',
      route_km: 20.7,
      route_line: [
        [24.105, 56.949],
        [24.3, 57.1],
      ],
    },
    {
      ...QUEST,
      id: noLine,
      title: { en: 'Castles', lv: 'Pilis' },
      beginner_friendly: false,
      status: 'draft',
      route_km: null,
      route_line: null,
    },
  )

  await page.goto(`/admin/quests/${noLine}`)
  await expect(page.getByRole('heading', { name: 'Route library' })).toBeVisible()
  await expect(page.getByText(/^Add the quest's route first/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Make a route from this quest' })).toBeDisabled()

  await page.goto(`/admin/quests/${id}`)
  await page.getByRole('button', { name: 'Make a route from this quest' }).click()
  await expect(page.getByText('A route was made: check it, then publish it.')).toBeVisible()
  expect(server.routes).toMatchObject([
    {
      title: { en: 'Lighthouses', lv: 'Bākas' },
      summary: { en: 'Along the gulf', lv: 'Gar līci' },
      // The quest's theme, as it is a kind of road too.
      kinds: ['coast'],
      learner_friendly: true,
      quest_id: id,
      status: 'draft',
      cover_path: null,
    },
  ])
  const routeId = String(server.routes[0].id)
  await expect(page).toHaveURL(new RegExp(`/admin/routes/${routeId}$`))
  await expect(page.getByLabel('Title in English')).toHaveValue('Lighthouses')
  await expect(page.getByRole('button', { name: 'Coast' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('switch', { name: 'Learner-friendly' })).toBeChecked()
  await expect(page.getByLabel('Quest on this route')).toHaveValue(id)
  await expect(page.locator('.route-map__canvas canvas')).toBeVisible()

  // Back on the quest, its route instead of the button; asking again makes nothing new.
  await page.goto(`/admin/quests/${id}`)
  await expect(page.getByRole('link', { name: /Lighthouses.*Draft/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Make a route from this quest' })).toHaveCount(0)

  // Another route can't take the same quest.
  await page.goto('/admin/routes/new')
  await page.getByLabel('Title in English').fill('Lighthouses, the long way')
  await page.getByLabel('Quest on this route').selectOption({ label: 'Lighthouses · Published' })
  await page.getByRole('button', { name: 'Save route' }).click()
  await expect(page.getByRole('alert')).toHaveText('That quest already runs on another route.')
  expect(server.routes).toHaveLength(1)
  // The database refused the second route on purpose: a 409.
  expect(errors.filter((error) => !error.includes('status of 409'))).toEqual([])
})

test('a route is drawn on the map by marking points, and drawn again later (D89)', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  const id = '00000000-0000-4000-8000-0000000000a7'
  const route = {
    id,
    title: { en: 'Forest road', lv: 'Meža ceļš' },
    summary: {},
    kinds: [],
    surface: 'paved',
    learner_friendly: false,
    quest_id: null,
    status: 'draft',
    route_km: null,
    route_line: null,
    start_town: null,
    start_near: null,
    cover_path: null,
    updated_at: '2026-12-27T10:00:00Z',
  }
  server.routes.push(route)
  await page.goto(`/admin/routes/${id}`)
  await page.getByRole('link', { name: 'Draw on the map' }).click()
  await expect(page.getByRole('button', { name: 'Show where I am' })).toBeVisible()
  const save = page.getByRole('button', { name: 'Save the line' })
  const map = page.locator('.map-picker__map')
  await map.click({ position: { x: 80, y: 120 } })
  // One point is no line yet.
  await expect(save).toBeDisabled()
  await map.click({ position: { x: 180, y: 180 } })
  await map.click({ position: { x: 260, y: 100 } })
  await save.click()
  await expect(page.getByText('Line saved.')).toBeVisible()
  expect(server.routes[0].route_line).toHaveLength(3)
  await expect(page.locator('.route-map__canvas canvas')).toBeVisible()

  // Opened again, it has its points.
  await page.getByRole('link', { name: 'Draw on the map' }).click()
  await expect(page.getByText('3 marks.')).toBeVisible()

  // A line from a GPX file has too many points to move by hand: a new one replaces it.
  server.routes[0].route_line = Array.from({ length: 200 }, (_, i) => [24 + i / 1000, 57])
  await page.goto(`/admin/routes/${id}/map`)
  await expect(page.getByText(/^This route has a line from a GPX file/)).toBeVisible()
  await expect(page.getByText('0 marks.')).toBeVisible()
  expect(errors).toEqual([])
})
