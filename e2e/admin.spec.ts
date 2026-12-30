import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mockAdminServer, RIGHT_CODE, SECRET } from './adminMock'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { expectNoMetadata, phonePhoto } from './phonePhoto'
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
import { mockKinServer } from './kinMock'
import { mockModerationServer } from './moderationMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * The admin area (M7 task 2, RK-190, D24): not there for riders, and behind a code from an
 * authenticator app for staff. What staff may do is the database's rule.
 */
test.use({ storageState: { cookies: [], origins: [] } })

async function start(page: Page, lang = 'en') {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockKinServer(page, {})
  await mockModerationServer(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
}

const LOG = [
  {
    id: 2,
    at: '2026-12-17T20:15:00Z',
    actor_id: RIDER.id,
    action: 'update',
    table_name: 'quests',
    row_id: 'q1',
    before: { title: 'Castles' },
    after: { title: 'Castle trail' },
  },
  {
    id: 1,
    at: '2026-12-17T19:00:00Z',
    actor_id: null,
    action: 'insert',
    table_name: 'staff',
    row_id: RIDER.id,
    before: null,
    after: { role: 'admin' },
  },
]

test('a rider finds no admin area: no row in Settings, and its address leads Home', async ({
  page,
}) => {
  await start(page)
  await page.goto('/settings')
  await expect(page.getByRole('link', { name: 'About' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0)
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible()
})

test('an admin sets up the code once, and only then sees the log', async ({ page }) => {
  const errors = collectErrors(page)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { unfinished: true })
  server.log = LOG
  await page.goto('/settings')
  await page.getByRole('link', { name: 'Admin' }).click()
  await expect(page.getByText(/signs you out on your other devices/)).toBeVisible()
  await expect(page.getByText('Castle trail')).toHaveCount(0)

  await page.getByRole('button', { name: 'Set it up' }).click()
  await expect(page.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible()
  await expect(page.getByText(SECRET)).toBeVisible()
  // One left over from an earlier try doesn't stand in the way.
  expect(server.cleared).toBe(1)

  await page.getByLabel('Six-digit code').fill(RIGHT_CODE)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Audit log' })).toBeVisible()
  await expect(page.getByText('Changed · quests')).toBeVisible()
  await expect(page.getByText('Added · staff')).toBeVisible()
  await page.getByText('Details').first().click()
  await expect(page.getByText(/"title": "Castle trail"/)).toBeVisible()
  // The key is shown once and kept nowhere.
  expect(
    await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage })),
  ).not.toContain(SECRET)
  expect(errors).toEqual([])
})

test('later only the code is asked; a wrong one is refused', async ({ page }) => {
  await start(page)
  await mockAdminServer(page, 'moderator', { verified: true })
  await page.goto('/admin')
  const code = page.getByLabel('Six-digit code')
  await code.fill('12a34')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('alert')).toContainText("That code isn't right")
  await code.fill('111111')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('alert')).toContainText("That code isn't right")
  await expect(code).toHaveValue('')

  await code.fill(RIGHT_CODE)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible()
  await expect(page.getByText('No reports waiting.')).toBeVisible()
  // The log and the switch are for admins.
  await expect(page.getByRole('heading', { name: 'Audit log' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Groups and chat' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Pins and photos in chat' })).toHaveCount(0)
})

test('an admin closes groups and chat to the tester list and opens them again', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true })
  await page.goto('/admin')
  await page.getByLabel('Six-digit code').fill(RIGHT_CODE)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Groups and chat' })).toBeVisible()
  const open = page.getByRole('switch', { name: 'Groups and chat open to everyone' })
  await expect(open).toBeChecked()
  await expect(page.getByText(/^On: every signed-in rider who is 16 or older/)).toBeVisible()

  await open.click()
  await expect(open).not.toBeChecked()
  await expect(page.getByText(/^Off: only riders on the tester list/)).toBeVisible()
  expect(server.groupsOpen).toBe(false)

  await open.click()
  await expect(open).toBeChecked()
  expect(server.groupsOpen).toBe(true)

  // Record opens the same way (D93); off to begin with.
  const record = page.getByRole('switch', { name: 'Record open to everyone' })
  await expect(record).not.toBeChecked()
  await record.click()
  await expect(record).toBeChecked()
  expect(server.recordOpen).toBe(true)
  expect(errors).toEqual([])
})

test('an admin turns pins and photos in direct messages off, and on again (M9b, D83)', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true })
  await page.goto('/admin')
  await page.getByLabel('Six-digit code').fill(RIGHT_CODE)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Pins and photos in chat' })).toBeVisible()
  const direct = page.getByRole('switch', { name: 'Location pins and photos in direct messages' })
  await expect(direct).toBeChecked()
  await expect(
    page.getByText(/^On: friends can share a location pin or send a photo/),
  ).toBeVisible()

  // Off in one click.
  await direct.click()
  await expect(direct).not.toBeChecked()
  await expect(page.getByText(/^Off: nobody can share a new location pin or photo/)).toBeVisible()
  expect(server.extras).toEqual({ direct: false, groups: false })

  await direct.click()
  await expect(direct).toBeChecked()
  expect(server.extras).toEqual({ direct: true, groups: false })
  expect(errors).toEqual([])
})

test("staff with no phone for notifications are told reports can't reach them", async ({
  page,
}) => {
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  server.phones = 0
  await page.goto('/admin')
  await expect(page.getByText(/New reports can't reach you/)).toBeVisible()
  await page.getByRole('link', { name: 'Notifications' }).click()
  await expect(page).toHaveURL(/\/settings\/notifications$/)
})

test('with a phone, nothing is said', async ({ page }) => {
  await start(page)
  await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Audit log' })).toBeVisible()
  await expect(page.getByText(/New reports can't reach you/)).toHaveCount(0)
})

test('an admin adds a partner, publishes it with both texts, and deletes it (M9 task 1)', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  await page.goto('/admin')
  await page.getByRole('link', { name: 'Partners' }).click()
  await expect(page.getByText('No partners yet.')).toBeVisible()
  await page.getByRole('link', { name: 'Add partner' }).click()
  await page.getByRole('button', { name: 'Service', exact: true }).click()
  await page.getByLabel('Name').fill(' Moto Serviss ')
  await page.getByRole('button', { name: 'Published' }).click()
  await page.getByRole('button', { name: 'Save partner' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    'To publish, write the description in English and Latvian.',
  )
  expect(server.partners).toEqual([])

  await page.getByLabel('Description in English').fill('Tyres and service')
  await page.getByLabel('Description in Latvian').fill('Riepas un serviss')
  await page.getByRole('button', { name: 'Latvian' }).click()
  await page.getByRole('button', { name: 'Save partner' }).click()
  await expect(page.getByText('Partner saved.')).toBeVisible()
  expect(server.partners).toMatchObject([
    {
      category: 'service',
      name: 'Moto Serviss',
      description: { en: 'Tyres and service', lv: 'Riepas un serviss' },
      languages: ['lv'],
      status: 'published',
      phone: null,
    },
  ])
  await expect(page.getByText('Service · Published')).toBeVisible()

  await page.getByRole('link', { name: /Moto Serviss/ }).click()
  await expect(page.getByLabel('Name')).toHaveValue('Moto Serviss')
  await page.getByRole('button', { name: 'Delete partner' }).click()
  await page.getByRole('button', { name: 'Tap again to delete' }).click()
  await expect(page.getByText('No partners yet.')).toBeVisible()
  expect(server.partners).toEqual([])
  expect(errors).toEqual([])
})

test("a partner's logo: added once it is saved, without metadata, and removed (M9 task 1)", async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  await page.goto('/admin/partners/new')
  await expect(page.getByText('Save the partner first, then add its logo.')).toBeVisible()

  const id = '00000000-0000-4000-8000-0000000000c1'
  server.partners.push({
    id,
    category: 'service',
    name: 'Moto Serviss',
    description: {},
    logo_path: null,
    website: null,
    phone: null,
    email: null,
    languages: [],
    status: 'draft',
    updated_at: '2026-12-23T10:00:00Z',
  })
  await page.goto(`/admin/partners/${id}`)
  await expect(page.getByText('No logo yet.')).toBeVisible()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Add logo' }).click()
  await (
    await chooser
  ).setFiles({ name: 'logo.jpg', mimeType: 'image/jpeg', buffer: await phonePhoto(page) })
  await expect(page.getByText('Logo saved.')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Logo of Moto Serviss' })).toBeVisible()
  const [path, file] = [...server.media.entries()][0]
  expect(path).toMatch(new RegExp(`^partners/${id}/[0-9]{13}\\.(webp|jpg)$`))
  expect(server.partners[0].logo_path).toBe(path)
  expectNoMetadata(file.bytes)

  await page.getByRole('button', { name: 'Remove logo' }).click()
  await expect(page.getByText('Logo removed.')).toBeVisible()
  expect(server.partners[0].logo_path).toBeNull()
  expect(server.media.size).toBe(0)
  expect(errors).toEqual([])
})

test("a partner's cover and photos, six at most, and Sponsored (D87, D88)", async ({ page }) => {
  const errors = collectErrors(page)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  const id = '00000000-0000-4000-8000-0000000000f2'
  server.partners.push({
    id,
    category: 'stay',
    name: 'Viesu nams',
    description: {},
    logo_path: null,
    website: null,
    phone: null,
    email: null,
    languages: [],
    status: 'draft',
    updated_at: '2026-12-27T10:00:00Z',
    cover_path: null,
    photo_paths: [],
    sponsored: false,
  })
  const buffer = await phonePhoto(page)
  await page.goto(`/admin/partners/${id}`)
  const put = async (button: string) => {
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: button }).click()
    await (await chooser).setFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer })
  }
  await put('Add cover')
  await expect(page.getByRole('button', { name: 'Change cover' })).toBeVisible()
  for (let n = 1; n <= 6; n += 1) {
    await put('Add photo')
    await expect(page.locator('.partner-photos li')).toHaveCount(n)
  }
  // Six is the most.
  await expect(page.getByRole('button', { name: 'Add photo' })).toHaveCount(0)
  // The cover and the photos, each with its small copy.
  expect(server.media.size).toBe(14)
  for (const file of server.media.values()) expectNoMetadata(file.bytes)
  await page.getByRole('button', { name: 'Remove photo 2' }).click()
  await expect(page.locator('.partner-photos li')).toHaveCount(5)
  expect(server.partners[0].photo_paths).toHaveLength(5)
  expect(server.media.size).toBe(12)

  const sponsored = page.getByRole('switch', { name: 'Sponsored' })
  await expect(sponsored).not.toBeChecked()
  await sponsored.check()
  await page.getByRole('button', { name: 'Save partner' }).click()
  await expect(page.getByText('Partner saved.')).toBeVisible()
  expect(server.partners[0]).toMatchObject({ sponsored: true, cover_path: expect.any(String) })

  // Only for testers: published, but not for riders; the list says so, and it can be switched back.
  await page.getByRole('link', { name: /Viesu nams/ }).click()
  await page.getByRole('switch', { name: 'Only for testers' }).check()
  await page.getByRole('button', { name: 'Save partner' }).click()
  await expect(page.getByRole('link', { name: /Viesu nams.*Only for testers/ })).toBeVisible()
  expect(server.partners[0]).toMatchObject({ testers_only: true })
  // Deleted, it takes its pictures with it.
  await page.getByRole('link', { name: /Viesu nams/ }).click()
  await page.getByRole('button', { name: 'Delete partner' }).click()
  await page.getByRole('button', { name: 'Tap again to delete' }).click()
  await expect(page.getByText('No partners yet.')).toBeVisible()
  expect(server.media.size).toBe(0)
  expect(errors).toEqual([])
})

test("a partner's place: an address, a point on the map and opening hours (M9 task 1)", async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  const id = '00000000-0000-4000-8000-0000000000c2'
  server.partners.push({
    id,
    category: 'eat',
    name: 'Ceļmalas kafejnīca',
    description: {},
    logo_path: null,
    website: null,
    phone: null,
    email: null,
    languages: [],
    status: 'draft',
    updated_at: '2026-12-23T10:00:00Z',
  })
  await page.goto(`/admin/partners/${id}`)
  await expect(page.getByText('No places yet.')).toBeVisible()
  await page.getByRole('link', { name: 'Add place' }).click()
  await page.getByRole('button', { name: 'Save place' }).click()
  await expect(page.getByRole('alert')).toHaveText('Enter the address, up to 200 characters.')
  await page.getByLabel('Address').fill(' Brīvības iela 1, Rīga ')
  await page.getByRole('button', { name: 'Save place' }).click()
  await expect(page.getByRole('alert')).toHaveText('Pick the place on the map.')

  await page.getByRole('button', { name: 'Pick on the map' }).click()
  await page.getByRole('button', { name: 'Pin the middle of the map' }).click()
  await page.getByRole('button', { name: 'Use this point' }).click()
  await expect(page.getByRole('button', { name: 'Change the point' })).toBeVisible()

  await page.getByLabel('Monday: opens').fill('09:00')
  await page.getByLabel('Monday: closes').fill('18:00')
  await page.getByLabel('Tuesday: opens').fill('10:00')
  await page.getByRole('button', { name: 'Save place' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    'Give each open day an opening and a closing time, opening first.',
  )
  await page.getByLabel('Tuesday: opens').fill('')
  await page.getByRole('button', { name: 'Save place' }).click()
  await expect(page.getByText('Place saved.')).toBeVisible()
  expect(server.places).toMatchObject([
    {
      partner_id: id,
      name: null,
      address: 'Brīvības iela 1, Rīga',
      opening_hours: { mon: [['09:00', '18:00']] },
    },
  ])
  expect(String(server.places[0].location)).toMatch(
    /^SRID=4326;POINT\(2[0-8]\.[0-9]+ 5[3-9]\.[0-9]+\)$/,
  )

  await page.getByRole('link', { name: /Brīvības iela 1/ }).click()
  await expect(page.getByLabel('Monday: closes')).toHaveValue('18:00')
  await page.getByRole('button', { name: 'Delete place' }).click()
  await page.getByRole('button', { name: 'Tap again to delete' }).click()
  await expect(page.getByText('No places yet.')).toBeVisible()
  expect(server.places).toEqual([])
  expect(errors).toEqual([])
})

test('an admin adds a theme, then a draft quest in it, and deletes the draft (M9 task 3)', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  await page.goto('/admin')
  await page.getByRole('link', { name: 'Quests' }).click()
  await expect(page.getByText(/^No themes yet/)).toBeVisible()
  await page.getByRole('link', { name: 'Add theme' }).click()
  // No address name to type: it is made from the English name, capitals and all.
  await expect(page.getByLabel('Short name')).toHaveCount(0)
  await page.getByLabel('Name in English').fill('Coast')
  await page.getByLabel('Name in Latvian').fill('Piekraste')
  await page.getByRole('button', { name: 'Published' }).click()
  await page.getByRole('button', { name: 'Save theme' }).click()
  await expect(page.getByText('Theme saved.')).toBeVisible()
  expect(server.themes).toMatchObject([
    { slug: 'coast', name: { en: 'Coast', lv: 'Piekraste' }, icon: 'wave', status: 'published' },
  ])
  // A second one of that name gets a number; the first keeps its address when it is renamed.
  await page.getByRole('link', { name: 'Add theme' }).click()
  await page.getByLabel('Name in English').fill('COAST')
  await page.getByLabel('Name in Latvian').fill('Jūra')
  await page.getByRole('button', { name: 'Save theme' }).click()
  await expect(page.getByRole('link', { name: /COAST/ })).toBeVisible()
  expect(server.themes[1]).toMatchObject({ slug: 'coast-2', name: { en: 'COAST' } })
  await page.getByRole('link', { name: /COAST/ }).click()
  await page.getByLabel('Name in English').fill('Seaside')
  await page.getByRole('button', { name: 'Save theme' }).click()
  await expect(page.getByRole('link', { name: /Seaside/ })).toBeVisible()
  expect(server.themes[1]).toMatchObject({ slug: 'coast-2', name: { en: 'Seaside' } })

  await page.getByRole('link', { name: 'Add quest' }).click()
  await page.getByLabel('Points').fill('40')
  await page.getByRole('button', { name: 'Save quest' }).click()
  await expect(page.getByRole('alert')).toHaveText('Pick a theme.')
  await page.getByRole('button', { name: 'Coast', exact: true }).click()
  await page.getByRole('button', { name: 'Save quest' }).click()
  await expect(page.getByRole('alert')).toHaveText('Points go from 50 to 500.')
  await page.getByLabel('Points').fill('150')
  await page.getByLabel('Title in English').fill('Lighthouses')
  await page.getByLabel('Title in Latvian').fill('Bākas')
  await page.getByRole('button', { name: 'Hard' }).click()
  await page.getByRole('button', { name: 'Save quest' }).click()
  await expect(page.getByText('Quest saved.')).toBeVisible()
  expect(server.quests).toMatchObject([
    {
      kind: 'thematic',
      theme_id: server.themes[0].id,
      partner_id: null,
      title: { en: 'Lighthouses', lv: 'Bākas' },
      difficulty: 'hard',
      points: 150,
      // New quests are done in order, unless the admin turns it off.
      in_order: true,
    },
  ])
  // A new draft goes on to its map; Back is the draft itself.
  await expect(page).toHaveURL(new RegExp(`/admin/quests/${String(server.quests[0].id)}/map$`))
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/quests/${String(server.quests[0].id)}$`))
  await expect(page.getByText('Draft', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Delete draft' }).click()
  await page.getByRole('button', { name: 'Tap again to delete' }).click()
  await expect(page.getByText('No quests yet.')).toBeVisible()
  expect(server.quests).toEqual([])
  expect(errors).toEqual([])
})

test("a draft quest's route comes from a GPX file and shows on the map (M9 task 3)", async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  const id = '00000000-0000-4000-8000-0000000000d1'
  server.themes.push({
    id: 't1',
    slug: 'coast',
    name: { en: 'Coast', lv: 'Piekraste' },
    icon: 'wave',
    position: 0,
    status: 'published',
  })
  server.quests.push({
    id,
    kind: 'thematic',
    theme_id: 't1',
    partner_id: null,
    title: { en: 'Lighthouses', lv: 'Bākas' },
    summary: {},
    difficulty: 'medium',
    beginner_friendly: false,
    in_order: false,
    points: 100,
    available_from: null,
    available_until: null,
    status: 'draft',
    route_km: null,
    route_line: null,
    updated_at: '2026-12-23T10:00:00Z',
  })
  const gpx = (points: string) =>
    Buffer.from(
      `<?xml version="1.0"?><gpx version="1.1"><trk><trkseg>${points}</trkseg></trk></gpx>`,
    )
  await page.goto(`/admin/quests/${id}`)
  await expect(page.getByText('No route yet.')).toBeVisible()

  let chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Add from a GPX file' }).click()
  await (
    await chooser
  ).setFiles({
    name: 'paris.gpx',
    mimeType: 'application/gpx+xml',
    buffer: gpx('<trkpt lat="48.85" lon="2.35"/><trkpt lat="48.86" lon="2.36"/>'),
  })
  await expect(page.getByRole('alert')).toHaveText('That route leaves the Baltics.')
  expect(server.quests[0].route_line).toBeNull()

  chooser = page.waitForEvent('filechooser')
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
  await expect(page.getByText('Route saved.')).toBeVisible()
  expect(server.quests[0].route_line).toEqual([
    [24.105, 56.949],
    [24.2, 57.0],
    [24.3, 57.1],
  ])
  await expect(page.getByRole('button', { name: 'Replace from a GPX file' })).toBeVisible()
  await expect(page.locator('.route-map__canvas canvas')).toBeVisible()
  await expect(page.getByText(/^20\.\d km$/)).toBeVisible()
  expect(errors).toEqual([])
})

test('a quest gets a checkpoint on the map, then is published, and can be archived (M9 task 3)', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  const id = '00000000-0000-4000-8000-0000000000d2'
  server.themes.push({
    id: 't1',
    slug: 'coast',
    name: { en: 'Coast', lv: 'Piekraste' },
    icon: 'wave',
    position: 0,
    status: 'published',
  })
  server.quests.push({
    id,
    kind: 'thematic',
    theme_id: 't1',
    partner_id: null,
    title: { en: 'Lighthouses', lv: 'Bākas' },
    summary: {},
    difficulty: 'medium',
    beginner_friendly: false,
    in_order: false,
    points: 100,
    available_from: null,
    available_until: null,
    status: 'draft',
    route_km: 20.7,
    route_line: [
      [24.105, 56.949],
      [24.3, 57.1],
    ],
    updated_at: '2026-12-23T10:00:00Z',
  })
  server.log = [
    {
      id: 7,
      at: '2026-12-23T11:00:00Z',
      actor_id: RIDER.id,
      action: 'insert',
      table_name: 'quests',
      row_id: id,
      before: null,
      after: { status: 'draft' },
    },
  ]
  await page.goto(`/admin/quests/${id}`)
  await expect(page.getByText('No stops yet.')).toBeVisible()
  // Its history, from the audit log (part 3d).
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible()
  await expect(page.getByText('Added · the quest')).toBeVisible()
  await page.getByRole('button', { name: 'Publish quest' }).click()
  await page.getByRole('button', { name: 'Tap again to confirm' }).click()
  await expect(page.getByRole('alert')).toHaveText('Add at least one stop first.')
  expect(server.quests[0].status).toBe('draft')

  await page.getByRole('link', { name: 'Add stop' }).click()
  await page.getByLabel('Name in English').fill('Daugavgrīva')
  await page.getByRole('button', { name: 'Save stop' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    'Give the name in English and Latvian, up to 80 characters.',
  )
  await page.getByLabel('Name in Latvian').fill('Daugavgrīva')
  await page.getByLabel('Photo to take, in English').fill('Your bike with the lighthouse')
  await page.getByLabel('Photo to take, in Latvian').fill('Tavs motocikls ar bāku')
  await page.getByRole('button', { name: 'Save stop' }).click()
  await expect(page.getByRole('alert')).toHaveText('Pick the stop on the map.')
  await page.getByRole('button', { name: 'Pick on the map' }).click()
  await page.getByRole('button', { name: 'Pin the middle of the map' }).click()
  await page.getByRole('button', { name: 'Use this point' }).click()
  await page.getByRole('button', { name: '100 m' }).click()
  await page.getByRole('button', { name: 'Save stop' }).click()
  await expect(page.getByText('Stop saved.')).toBeVisible()
  expect(server.checkpoints).toMatchObject([
    {
      quest_id: id,
      position: 1,
      name: { en: 'Daugavgrīva', lv: 'Daugavgrīva' },
      photo_rule: { en: 'Your bike with the lighthouse', lv: 'Tavs motocikls ar bāku' },
      hint: null,
      radius_m: 100,
    },
  ])
  await expect(page.getByRole('link', { name: /1\. Daugavgrīva/ })).toBeVisible()

  await page.getByRole('button', { name: 'Publish quest' }).click()
  await page.getByRole('button', { name: 'Tap again to confirm' }).click()
  await expect(page.getByText('Quest published.')).toBeVisible()
  expect(server.quests[0].status).toBe('published')
  await expect(page.getByRole('link', { name: 'Add stop' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Archive quest' }).click()
  await page.getByRole('button', { name: 'Tap again to confirm' }).click()
  await expect(page.getByText('Quest archived.')).toBeVisible()
  expect(server.quests[0].status).toBe('archived')
  // The first Publish was refused by the database on purpose (no checkpoint yet): a 400.
  expect(errors.filter((error) => !error.includes('status of 400'))).toEqual([])
})

test('a published quest is copied as a new version, its checkpoints moved and a cover added (M9 task 3)', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  const id = '00000000-0000-4000-8000-0000000000d3'
  server.themes.push({
    id: 't1',
    slug: 'coast',
    name: { en: 'Coast', lv: 'Piekraste' },
    icon: 'wave',
    position: 0,
    status: 'published',
  })
  server.quests.push({
    id,
    kind: 'thematic',
    theme_id: 't1',
    partner_id: null,
    title: { en: 'Lighthouses', lv: 'Bākas' },
    summary: {},
    difficulty: 'medium',
    beginner_friendly: false,
    in_order: true,
    points: 100,
    available_from: null,
    available_until: null,
    status: 'published',
    route_km: 20.7,
    route_line: [
      [24.105, 56.949],
      [24.3, 57.1],
    ],
    cover_path: null,
    replaces: null,
    updated_at: '2026-12-23T10:00:00Z',
  })
  for (const [position, name] of [
    [1, 'Daugavgrīva'],
    [2, 'Saulkrasti'],
  ] as const) {
    server.checkpoints.push({
      id: randomUUID(),
      quest_id: id,
      position,
      name: { en: name, lv: name },
      hint: null,
      photo_rule: { en: 'The lighthouse', lv: 'Bāka' },
      location: 'SRID=4326;POINT(24.2 57.0)',
      radius_m: 200,
    })
  }
  await page.goto(`/admin/quests/${id}`)
  // Published: no moving, no adding.
  await expect(page.getByRole('button', { name: 'Move Saulkrasti up' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Copy as new version' }).click()
  await expect(page.getByText('A new version was made: change it, then publish it.')).toBeVisible()
  const copy = server.quests[1]
  expect(copy).toMatchObject({ status: 'draft', replaces: id, cover_path: null })
  await expect(page).toHaveURL(new RegExp(`/admin/quests/${String(copy.id)}$`))
  await expect(
    page.getByText('This is a new version: publishing it archives the one it replaces.'),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Move Saulkrasti up' }).click()
  await expect(page.getByRole('link', { name: /^1\. Saulkrasti/ })).toBeVisible()
  expect(
    server.checkpoints
      .filter((c) => c.quest_id === copy.id)
      .sort((a, b) => Number(a.position) - Number(b.position))
      .map((c) => (c.name as { en: string }).en),
  ).toEqual(['Saulkrasti', 'Daugavgrīva'])

  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Add cover' }).click()
  await (
    await chooser
  ).setFiles({ name: 'coast.jpg', mimeType: 'image/jpeg', buffer: await phonePhoto(page) })
  await expect(page.getByText('Cover saved.')).toBeVisible()
  const [coverPath, file] = [...server.media.entries()][0]
  expect(coverPath).toMatch(new RegExp(`^quests/${String(copy.id)}/[0-9]{13}\\.(webp|jpg)$`))
  expect(server.quests.find((q) => q.id === copy.id)?.cover_path).toBe(coverPath)
  expectNoMetadata(file.bytes)
  // Its small copy for tiles, named one millisecond later.
  const [smallPath, small] = [...server.media.entries()][1]
  expect(Number(/(\d{13})\./.exec(smallPath)![1])).toBe(
    Number(/(\d{13})\./.exec(coverPath)![1]) + 1,
  )
  expectNoMetadata(small.bytes)
  expect(file.bytes.length).toBeLessThanOrEqual(300 * 1024)
  expect(small.bytes.length).toBeLessThanOrEqual(Math.min(file.bytes.length, 90 * 1024))
  await expect(page.getByRole('img', { name: 'Cover' })).toBeVisible()
  expect(errors).toEqual([])
})

const DRAFT_QUEST = {
  kind: 'thematic',
  theme_id: 't1',
  partner_id: null,
  title: { en: 'Towers', lv: 'Torņi' },
  summary: {},
  difficulty: 'medium',
  beginner_friendly: false,
  in_order: true,
  points: 100,
  available_from: null,
  available_until: null,
  status: 'draft',
  route_km: null,
  route_line: null,
  updated_at: '2026-12-27T10:00:00Z',
}

test('a quest from spots: several marked in one go, moved, removed, and published without a route', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  const id = '00000000-0000-4000-8000-0000000000d7'
  server.quests.push({ ...DRAFT_QUEST, id })
  await page.goto(`/admin/quests/${id}`)
  await page.getByRole('link', { name: 'Mark spots on the map' }).click()
  const map = page.locator('.map-picker__map')
  await expect(page.getByRole('button', { name: 'Show where I am' })).toBeVisible()
  await expect(page.getByText('0 marks.')).toBeVisible()
  await map.click({ position: { x: 80, y: 120 } })
  await map.click({ position: { x: 180, y: 180 } })
  await map.click({ position: { x: 260, y: 100 } })
  await map.click({ position: { x: 120, y: 260 } })
  await expect(page.getByText('4 marks.')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('3 marks.')).toBeVisible()
  // A tap on a mark picks it: no new mark under it. Removed, the others close up.
  await page.getByRole('button', { name: 'Mark 2', exact: true }).click()
  await expect(page.getByText('3 marks.')).toBeVisible()
  await page.getByRole('button', { name: 'Remove mark 2' }).click()
  await expect(page.locator('.map-mark')).toHaveText(['1', '2'])
  // Dragged, a mark moves and stays the same mark.
  const mark = (await page.getByRole('button', { name: 'Mark 1', exact: true }).boundingBox())!
  await page.mouse.move(mark.x + 22, mark.y + 22)
  await page.mouse.down()
  await page.mouse.move(mark.x + 82, mark.y + 62, { steps: 5 })
  await page.mouse.up()
  await expect(page.getByText('2 marks.')).toBeVisible()
  await page.getByRole('button', { name: 'Save marks' }).click()
  await expect(page.getByText('Marks saved.')).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`/admin/quests/${id}$`))
  expect(server.checkpoints).toMatchObject([
    { quest_id: id, position: 1, radius_m: 50, name: {} },
    { quest_id: id, position: 2, radius_m: 50, name: {} },
  ])

  // Each mark waits for its texts; saving the map again keeps the ones it has.
  await expect(page.getByText(/Needs its name and photo rule/)).toHaveCount(2)
  for (const c of server.checkpoints) {
    c.name = { en: 'Tower', lv: 'Tornis' }
    c.photo_rule = { en: 'Your bike', lv: 'Tavs motocikls' }
  }
  await page.getByRole('link', { name: 'Mark spots on the map' }).click()
  await page.getByRole('button', { name: 'Mark the middle of the map' }).click()
  await page.getByRole('button', { name: 'Save marks' }).click()
  await expect(page.getByText('Marks saved.')).toBeVisible()
  expect(server.checkpoints.map((c) => c.name)).toEqual([
    { en: 'Tower', lv: 'Tornis' },
    { en: 'Tower', lv: 'Tornis' },
    {},
  ])

  await expect(page.getByText('No route yet.')).toBeVisible()
  await page.getByRole('button', { name: 'Publish quest' }).click()
  await page.getByRole('button', { name: 'Tap again to confirm' }).click()
  await expect(page.getByText('Quest published.')).toBeVisible()
  await page.goto(`/admin/quests/${id}/map`)
  await expect(page.getByText(/^Only a draft's spots can be changed/)).toBeVisible()
  expect(errors).toEqual([])
})

test('Pitstop categories: added, moved, hidden, given a cover, and deleted only without partners (D86)', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  server.partners.push({ id: 'p1', category: 'school', name: 'Moto skola', status: 'draft' })
  await page.goto('/admin')
  await page.getByRole('link', { name: 'Pitstop categories' }).click()
  const names = page.locator('.admin-cp b')
  await expect(names).toHaveCount(8)
  await page.getByRole('link', { name: 'Add category' }).click()
  await page.getByLabel('Name in English').fill('Tyres & more')
  await page.getByRole('button', { name: 'Save category' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    'Give the name in English and Latvian, up to 60 characters.',
  )
  await page.getByLabel('Name in Latvian').fill('Riepas')
  await page.getByRole('button', { name: 'fuel', exact: true }).click()
  await page.getByRole('button', { name: 'Save category' }).click()
  await expect(page.getByText('Category saved.')).toBeVisible()
  // It opens as itself, ready for its cover.
  await expect(page).toHaveURL(/\/admin\/categories\/tyres-more$/)
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Add cover' }).click()
  await (
    await chooser
  ).setFiles({ name: 'tyres.jpg', mimeType: 'image/jpeg', buffer: await phonePhoto(page) })
  await expect(page.getByText('Cover saved.')).toBeVisible()
  const [path, file] = [...server.media.entries()][0]
  expect(path).toMatch(/^categories\/tyres-more\/[0-9]{13}\.(webp|jpg)$/)
  expectNoMetadata(file.bytes)
  expect(server.categories.find((c) => c.slug === 'tyres-more')).toMatchObject({
    name: { en: 'Tyres & more', lv: 'Riepas' },
    icon: 'fuel',
    position: 9,
    hidden: false,
    cover_path: path,
  })

  await page.goto('/admin/categories')
  await page.getByRole('button', { name: 'Move Tyres & more up' }).click()
  await expect(names.nth(7)).toContainText('Tyres & more')

  // With a partner, even a draft: hidden, never deleted.
  await page.getByRole('link', { name: /Moto schools/ }).click()
  await page.getByRole('button', { name: 'Delete category' }).click()
  await page.getByRole('button', { name: 'Tap again to delete' }).click()
  await expect(page.getByRole('alert')).toHaveText(/^A category with partners can't be deleted/)
  await page.getByRole('switch', { name: 'Hidden' }).check()
  await page.getByRole('button', { name: 'Save category' }).click()
  await expect(page.getByRole('link', { name: /Moto schools/ })).toContainText('Hidden')
  expect(server.categories.find((c) => c.slug === 'school')?.hidden).toBe(true)

  // Bike evacuation stays for the breakdown help; one without partners goes.
  await page.getByRole('link', { name: /Bike evacuation/ }).click()
  await expect(page.getByText(/^Riders don't see it in Pitstop. The breakdown help/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Delete category' })).toHaveCount(0)
  await page.goto('/admin/categories/instructor')
  await page.getByRole('button', { name: 'Delete category' }).click()
  await page.getByRole('button', { name: 'Tap again to delete' }).click()
  await expect(page.getByText('Category deleted.')).toBeVisible()
  await expect(names).toHaveCount(8)
  // The refused delete answered 409 on purpose.
  expect(errors.filter((error) => !error.includes('status of 409'))).toEqual([])
})

test('an admin adds badges; a published one keeps what earns it (M11 task 1)', async ({ page }) => {
  const errors = collectErrors(page)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  await page.goto('/admin')
  await page.getByRole('link', { name: 'Badges' }).click()
  await expect(page.getByText('No badges yet.')).toBeVisible()
  await expect(page.getByText(/^Badges never reward speed/)).toBeVisible()

  await page.getByRole('link', { name: 'Add a badge' }).click()
  await expect(page.getByLabel('Short name')).toHaveCount(0)
  await page.getByLabel('Name in English').fill('First quest')
  await page.getByLabel('Name in Latvian').fill('Pirmā misija')
  await page.getByLabel('How to earn it, in English').fill('Complete any quest.')
  await page.getByLabel('How to earn it, in Latvian').fill('Pabeidz jebkuru misiju.')
  await page.getByLabel('Points').fill('10')
  await page.getByRole('button', { name: 'Save badge' }).click()
  await expect(page.getByRole('alert')).toHaveText('Points are 0, or 25 to 250.')
  await page.getByLabel('Points').fill('50')
  await page.getByRole('button', { name: 'Published' }).click()
  await page.getByRole('button', { name: 'Save badge' }).click()
  await expect(page.getByText('Badge saved.')).toBeVisible()
  expect(server.badges).toMatchObject([
    {
      slug: 'first-quest',
      category: 'quests',
      rule: 'quests',
      threshold: 1,
      points: 50,
      status: 'published',
    },
  ])
  const first = page.getByRole('link', { name: /First quest/ })
  await expect(first).toContainText('Published · 50 points')

  // Published: what earns it and what it pays are shown, not changed; its words may change.
  await first.click()
  await expect(page.getByText(/^Published: what earns it/)).toBeVisible()
  await expect(page.getByLabel('Points')).toBeDisabled()
  await expect(page.getByLabel('Earned for')).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Delete draft' })).toHaveCount(0)
  await page.getByLabel('Name in English').fill('First of many')
  await page.getByRole('button', { name: 'Save badge' }).click()
  await expect(page.getByText('Badge saved.')).toBeVisible()
  // Renamed, its address name stays.
  expect(server.badges[0]).toMatchObject({
    slug: 'first-quest',
    name: { en: 'First of many' },
    points: 50,
  })

  // A limited edition for bikes: no points, and open for at least a week.
  await page.getByRole('link', { name: 'Add a badge' }).click()
  await page.getByRole('button', { name: 'Season' }).click()
  await page.getByLabel('Name in English').fill('Midsummer')
  await page.getByLabel('Name in Latvian').fill('Jāņi')
  await page.getByLabel('How to earn it, in English').fill('Add a bike in Midsummer week.')
  await page.getByLabel('How to earn it, in Latvian').fill('Pievieno motociklu Jāņu nedēļā.')
  await page.getByLabel('Earned for').selectOption('bikes')
  await expect(page.getByLabel('Points')).toBeDisabled()
  await expect(page.getByText(/pay no points/)).toBeVisible()
  await page.getByLabel('First day').fill('2027-06-20')
  await page.getByLabel('Last day').fill('2027-06-25')
  await page.getByRole('button', { name: 'Save badge' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    "A limited edition's last day is at least 7 days after its first.",
  )
  await page.getByLabel('Last day').fill('2027-06-27')
  await page.getByRole('button', { name: 'Save badge' }).click()
  await expect(page.getByRole('heading', { name: 'Limited edition' })).toBeVisible()
  expect(server.badges[1]).toMatchObject({
    slug: 'midsummer',
    rule: 'bikes',
    points: 0,
    starts_on: '2027-06-20',
    ends_on: '2027-06-27',
    status: 'draft',
  })

  await page.getByRole('link', { name: /Midsummer/ }).click()
  await page.getByRole('button', { name: 'Delete draft' }).click()
  await page.getByRole('button', { name: 'Tap again to delete' }).click()
  await expect(page.getByText('Badge deleted.')).toBeVisible()
  expect(server.badges).toHaveLength(1)
  expect(errors).toEqual([])
})

test('an admin adds an official challenge; once published its goal stays (M11 task 3)', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  await page.goto('/admin')
  await page.getByRole('link', { name: 'Challenges' }).click()
  await expect(page.getByText('No official challenges yet.')).toBeVisible()
  await page.getByRole('link', { name: 'Add a challenge' }).click()
  await expect(page.getByLabel('Short name')).toHaveCount(0)
  await page.getByLabel('Title in English').fill('Castle month')
  await page.getByLabel('Title in Latvian').fill('Piļu mēnesis')
  await page.getByLabel('Summary in English').fill('Two castle quests in May.')
  await page.getByLabel('Summary in Latvian').fill('Divas piļu misijas maijā.')
  await page.getByLabel('How many').fill('2')
  await page.getByLabel('First day').fill('2027-05-01')
  await page.getByLabel('Last day').fill('2027-05-05')
  await page.getByRole('button', { name: 'Save challenge' }).click()
  await expect(page.getByRole('alert')).toHaveText('Pick both days, at least 7 apart.')
  await page.getByLabel('Last day').fill('2027-05-31')
  await page.getByLabel('Points').fill('600')
  await page.getByRole('button', { name: 'Save challenge' }).click()
  await expect(page.getByRole('alert')).toHaveText('Points are 0, or 25 to 500.')
  await page.getByLabel('Points').fill('150')
  await page.getByRole('button', { name: 'Published' }).click()
  await page.getByRole('button', { name: 'Save challenge' }).click()
  await expect(page.getByText('Challenge saved.')).toBeVisible()
  expect(server.official).toMatchObject([
    {
      slug: 'castle-month',
      goal: 'quests',
      goal_value: 2,
      points: 150,
      starts_on: '2027-05-01',
      ends_on: '2027-05-31',
      status: 'published',
    },
  ])
  await page.getByRole('link', { name: /Castle month/ }).click()
  await expect(page.getByText(/^Published: its goal/)).toBeVisible()
  await expect(page.getByLabel('Goal')).toBeDisabled()
  await expect(page.getByLabel('Points')).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Delete draft' })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('Only for testers: on everything an admin publishes, and off again', async ({ page }) => {
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
  const id = {
    quest: randomUUID(),
    badge: randomUUID(),
    route: randomUUID(),
    theme: randomUUID(),
    official: randomUUID(),
  }
  server.quests.push({
    id: id.quest,
    kind: 'thematic',
    theme_id: 't1',
    partner_id: null,
    title: { en: 'Towers', lv: 'Torņi' },
    summary: {},
    difficulty: 'easy',
    beginner_friendly: false,
    in_order: true,
    points: 100,
    available_from: null,
    available_until: null,
    status: 'published',
    route_km: null,
    route_line: null,
    cover_path: null,
    replaces: null,
    updated_at: '2026-12-30T10:00:00Z',
    testers_only: false,
  })
  server.badges.push({
    id: id.badge,
    slug: 'towers',
    category: 'quests',
    name: { en: 'Tower rider', lv: 'Torņi' },
    how: { en: 'Complete a quest.', lv: 'Pabeidz misiju.' },
    icon: 'trophy',
    tone: 'sun',
    rule: 'quests',
    threshold: 1,
    quest_id: null,
    theme_id: null,
    points: 0,
    starts_on: null,
    ends_on: null,
    position: 0,
    status: 'published',
    testers_only: false,
  })
  server.routes.push({
    id: id.route,
    title: { en: 'Coast road', lv: 'Piekrastes ceļš' },
    summary: {},
    kinds: [],
    surface: 'paved',
    learner_friendly: false,
    quest_id: null,
    status: 'published',
    route_km: 20,
    route_line: [
      [24.105, 56.949],
      [24.3, 57.1],
    ],
    start_town: null,
    start_near: null,
    cover_path: null,
    updated_at: '2026-12-30T10:00:00Z',
    testers_only: false,
  })
  server.themes.push({
    id: id.theme,
    slug: 'towers',
    name: { en: 'Tower theme', lv: 'Torņi' },
    icon: 'flag',
    position: 0,
    status: 'published',
    testers_only: false,
  })
  server.official.push({
    id: id.official,
    slug: 'tower-month',
    title: { en: 'Tower month', lv: 'Torņu mēnesis' },
    summary: { en: 'Two towers.', lv: 'Divi torņi.' },
    goal: 'quests',
    goal_value: 2,
    theme_id: null,
    partner_id: null,
    badge_id: null,
    points: 100,
    starts_on: '2027-05-01',
    ends_on: '2027-05-31',
    status: 'published',
    testers_only: false,
  })
  const own = page.getByRole('switch', { name: 'Only for testers' })
  for (const [path, save, rows, list] of [
    [`quests/${id.quest}`, 'Save quest', () => server.quests, 'quests'],
    [`badges/${id.badge}`, 'Save badge', () => server.badges, 'badges'],
    [`routes/${id.route}`, 'Save route', () => server.routes, 'routes'],
    [`quests/themes/${id.theme}`, 'Save theme', () => server.themes, 'quests'],
    [`challenges/${id.official}`, 'Save challenge', () => server.official, 'challenges'],
  ] as const) {
    await page.goto(`/admin/${path}`)
    await expect(own).not.toBeChecked()
    await own.check()
    await page.getByRole('button', { name: save }).click()
    await expect.poll(() => rows().at(-1)!.testers_only).toBe(true)
    await page.goto(`/admin/${list}`)
    await expect(page.getByRole('link', { name: /Only for testers/ })).toBeVisible()
    await page.goto(`/admin/${path}`)
    await expect(own).toBeChecked()
    await own.uncheck()
    await page.getByRole('button', { name: save }).click()
    await expect.poll(() => rows().at(-1)!.testers_only).toBe(false)
  }
})

test('a moderator has no Partners', async ({ page }) => {
  await start(page)
  await mockAdminServer(page, 'moderator', { verified: true, codeHoursAgo: 1 })
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Partners' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Badges' })).toHaveCount(0)
  await page.goto('/admin/partners')
  await expect(page).toHaveURL(/\/admin$/)
})

test('a code typed more than 12 hours ago is asked for again', async ({ page }) => {
  const errors = collectErrors(page)
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 13 })
  server.log = LOG
  await page.goto('/admin')
  await expect(page.getByText(/more than 12 hours since you typed the code/)).toBeVisible()
  await expect(page.getByText('Changed · quests')).toHaveCount(0)
  await page.getByLabel('Six-digit code').fill(RIGHT_CODE)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Audit log' })).toBeVisible()
  await expect(page.getByText('Changed · quests')).toBeVisible()
  expect(errors).toEqual([])
})

test('one typed 11 hours ago opens the area without asking', async ({ page }) => {
  await start(page)
  const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 11 })
  server.log = LOG
  await page.goto('/admin')
  await expect(page.getByText('Changed · quests')).toBeVisible()
  await expect(page.getByLabel('Six-digit code')).toHaveCount(0)
})

test('an admin area left open closes when the code is 12 hours old', async ({ page }) => {
  await page.clock.install()
  await start(page)
  // Typed 11 hours 58 minutes ago: two minutes left.
  const server = await mockAdminServer(page, 'admin', {
    verified: true,
    codeHoursAgo: 11 + 58 / 60,
  })
  server.log = LOG
  await page.goto('/admin')
  await expect(page.getByText('Changed · quests')).toBeVisible()
  await page.clock.fastForward('03:00')
  await expect(page.getByText(/more than 12 hours since you typed the code/)).toBeVisible()
  await expect(page.getByText('Changed · quests')).toHaveCount(0)
})

for (const lang of LANGUAGE_CODES) {
  test(`the admin area fits a phone (${lang})`, async ({ page, context }, testInfo) => {
    test.slow()
    await fakeOpenFreeMap(context)
    await start(page, lang)
    const server = await mockAdminServer(page, 'admin')
    server.log = LOG
    // The warning too, in every language.
    server.phones = 0
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`) })
      await expectSosOnScreen(page)
    }
    await page.goto('/admin')
    await page.getByRole('button', { name: text(lang, 'admin.mfa.start') }).click()
    await expect(page.getByText(SECRET)).toBeVisible()
    await fits('set-up')
    await page.getByLabel(text(lang, 'admin.mfa.code')).fill(RIGHT_CODE)
    await page.getByRole('button', { name: text(lang, 'admin.mfa.send') }).click()
    await expect(page.getByRole('heading', { name: text(lang, 'admin.log.title') })).toBeVisible()
    await expect(page.getByRole('switch', { name: text(lang, 'admin.groups.label') })).toBeChecked()
    await expect(
      page.getByRole('switch', { name: text(lang, 'admin.extras.direct') }),
    ).toBeChecked()
    await expect(page.getByRole('link', { name: text(lang, 'admin.push.open') })).toBeVisible()
    await fits('log')
    await page.goto('/admin/partners/new')
    await expect(
      page.getByRole('heading', { name: text(lang, 'admin.partners.new') }),
    ).toBeVisible()
    await fits('partner')
    await page.goto('/admin/partners/00000000-0000-4000-8000-0000000000c3/places/new')
    await expect(page.getByRole('heading', { name: text(lang, 'admin.places.new') })).toBeVisible()
    await fits('place')
    await page.goto('/admin/quests/new')
    await expect(page.getByRole('heading', { name: text(lang, 'admin.quests.new') })).toBeVisible()
    await fits('quest')
    await page.goto('/admin/quests/00000000-0000-4000-8000-0000000000c4/checkpoints/new')
    await expect(
      page.getByRole('heading', { name: text(lang, 'admin.quests.newCheckpoint') }),
    ).toBeVisible()
    await fits('checkpoint')
    server.quests.push({ ...DRAFT_QUEST, id: '00000000-0000-4000-8000-0000000000c5' })
    await page.goto('/admin/quests/00000000-0000-4000-8000-0000000000c5/map')
    await page.getByRole('button', { name: text(lang, 'map.points.middle') }).click()
    await page.locator('.map-mark').click()
    await fits('spots')
    await page.goto('/admin/categories')
    await expect(page.locator('.admin-cp')).toHaveCount(8)
    await fits('categories')
    await page.goto('/admin/categories/tow')
    await expect(page.locator('.chip')).not.toHaveCount(0)
    await fits('category')
    await page.goto('/admin/routes')
    await expect(page.getByText(text(lang, 'admin.routes.none'))).toBeVisible()
    await fits('routes')
    await page.goto('/admin/routes/new')
    await expect(page.getByRole('heading', { name: text(lang, 'admin.routes.new') })).toBeVisible()
    await fits('route')
  })
}

for (const lang of LANGUAGE_CODES) {
  test(`the admin lists and their forms fit a phone (${lang})`, async ({ page, context }) => {
    test.slow()
    await fakeOpenFreeMap(context)
    await start(page, lang)
    const server = await mockAdminServer(page, 'admin', { verified: true, codeHoursAgo: 1 })
    const long = { en: 'Castles and manors of Vidzeme', lv: 'Vidzemes pilis un muižas' }
    const id = '00000000-0000-4000-8000-0000000000e1'
    server.themes.push({
      id,
      slug: 'castles',
      name: long,
      icon: 'wave',
      position: 0,
      status: 'published',
    })
    server.quests.push({ ...DRAFT_QUEST, id, theme_id: id, title: long })
    server.checkpoints.push({
      id,
      quest_id: id,
      position: 1,
      name: long,
      hint: null,
      photo_rule: { en: 'Your bike with the tower', lv: 'Tavs motocikls ar torni' },
      location: 'SRID=4326;POINT(24.2 57.0)',
      radius_m: 200,
    })
    server.badges.push({
      id,
      slug: 'castles',
      category: 'quests',
      name: long,
      how: long,
      icon: 'flag',
      tone: 'sun',
      rule: 'quests',
      threshold: 1,
      quest_id: null,
      theme_id: null,
      points: 50,
      starts_on: null,
      ends_on: null,
      position: 0,
      status: 'published',
    })
    server.official.push({
      id,
      slug: 'castles',
      title: long,
      summary: long,
      goal: 'quests',
      goal_value: 2,
      theme_id: null,
      partner_id: null,
      badge_id: null,
      points: 150,
      starts_on: '2027-05-01',
      ends_on: '2027-05-31',
      status: 'published',
    })
    for (const path of [
      '/admin/quests',
      `/admin/quests/${id}`,
      `/admin/quests/themes/${id}`,
      '/admin/badges',
      `/admin/badges/${id}`,
      '/admin/challenges',
      `/admin/challenges/${id}`,
    ]) {
      await page.goto(path)
      await expect(
        page
          .getByText(lang === 'lv' ? long.lv : long.en)
          .or(page.locator(`input[value="${long.en}"]`))
          .first(),
      ).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await expectSosOnScreen(page)
    }
  })
}
