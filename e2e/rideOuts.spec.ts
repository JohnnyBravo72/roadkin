import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { bike, mockGarageServer, type BikeRow } from './garageMock'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  startInLanguage,
  toastRegion,
} from './helpers'
import { groupRow, mockGroupsServer } from './groupsMock'
import { mockKinServer } from './kinMock'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { mockProfileServer } from './profileMock'
import { mockRideOutServer, rideRow, type RideRow } from './rideOutMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Posting ride-outs on the Ride tab (M5 task 2, RK-133, RK-135, RK-170; D18, D46): short and long
 * rides, the meeting point on the map, "Which bike today?", the preview, the form's checks, the
 * database's refusals and "Ride again", at 390×844. Every language: signedInScreens.spec.ts.
 * A fake Supabase and a fake OpenFreeMap answer.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const DAY = 86_400_000
const h1 = (page: Page) => page.getByRole('heading', { level: 1 })
const pad = (n: number) => String(n).padStart(2, '0')
/** The phone's date some days from now, YYYY-MM-DD. */
const dayIn = (days: number) => {
  const at = new Date(Date.now() + days * DAY)
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
}

async function start(
  page: Page,
  context: BrowserContext,
  { rides = [] as RideRow[], bikes = 2, bikesVisibility = 'nobody' } = {},
) {
  await fakeOpenFreeMap(context)
  await mockSupabaseAuth(page)
  await mockProfileServer(page, {
    display_name: 'Mārtiņš Ozols',
    bikes_visibility: bikesVisibility,
  })
  await mockKinServer(page, {})
  const honda = bike('Africa Twin', {
    manufacturer: 'Honda',
    type: 'adventure',
    is_main: true,
    created_at: '2026-12-08T10:00:00Z',
  })
  const yamaha = bike('MT-07', {
    manufacturer: 'Yamaha',
    type: 'naked',
    created_at: '2026-12-09T10:00:00Z',
  })
  const owned: BikeRow[] = [honda, yamaha].slice(0, bikes)
  await mockGarageServer(page, { bikes: owned })
  const server = await mockRideOutServer(page, {
    rides,
    bikes: [
      { id: honda.id, label: 'Honda Africa Twin', isMain: true },
      { id: yamaha.id, label: 'Yamaha MT-07' },
    ].slice(0, bikes),
  })
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, 'en')
  await startSignedIn(page)
  return { server, honda, yamaha }
}

/** Opens the map from the form, taps it and uses the point. */
async function pickMeetingPoint(page: Page, button = 'Put the pin on the map') {
  await page.getByRole('button', { name: button }).click()
  const picker = page.locator('.sheet .map-picker')
  await expect(picker.locator('canvas.maplibregl-canvas')).toBeVisible()
  await expect(picker.getByRole('status')).toHaveCount(0, { timeout: 20_000 })
  const box = (await picker.locator('.map-picker__frame').boundingBox())!
  await page.touchscreen.tap(box.x + box.width * 0.4, box.y + box.height * 0.5)
  await expect(page.getByText('Pin placed.')).toBeVisible()
  await page.getByRole('button', { name: 'Use this point' }).click()
  await expect(page.locator('.sheet')).not.toHaveClass(/is-open/)
}

test('a rider posts a short ride on another bike, sees the preview and finds it on the Ride tab', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  const { server, yamaha } = await start(page, context)
  await page.goto('/ride')
  await page.getByRole('button', { name: 'Plan a ride' }).click()
  await expect(h1(page)).toHaveText('New ride-out')
  await expect(page.getByRole('radio', { name: /Short ride/ })).toBeChecked()

  await page.getByLabel('Destination').fill('Cape Kolka')
  await page.getByLabel('Name of the meeting point').fill('Ulbroka fuel')
  await pickMeetingPoint(page)
  await expect(page.getByText('Pin on the map')).toBeVisible()
  await page.getByRole('button', { name: 'Tomorrow' }).click()
  await page.getByLabel('Time', { exact: true }).fill('10:00')
  await page.getByLabel('Back around (optional)').fill('16:30')

  // "Which bike today?": the main bike first and chosen; picking the Yamaha is for this ride only.
  const bikeRow = page.getByRole('group', { name: 'Your bike for this ride' })
  await expect(bikeRow).toContainText('Honda Africa Twin')
  await page.getByRole('button', { name: 'Change the bike for this ride' }).click()
  const sheet = page.getByRole('dialog', { name: 'Which bike today?' })
  await expect(sheet).toContainText('Only for this ride. Your main bike stays the same.')
  await expect(sheet.getByRole('button', { name: /Honda Africa Twin/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expectTouchTargets(page)
  await sheet.getByRole('button', { name: /Yamaha MT-07/ }).click()
  await expect(page.locator('.sheet')).not.toHaveClass(/is-open/)
  await expect(bikeRow).toContainText('Yamaha MT-07')

  // The preview: what riders see before they join, so no meeting place.
  const preview = page.locator('.ride-card--preview')
  await expect(preview).toContainText('Cape Kolka')
  await expect(preview).toContainText('Tomorrow · 10:00')
  await expect(preview).toContainText('Back around 16:30')
  // The town it starts in or near, worked out from the pin; the leader picks the next one (D73).
  const town = page.getByLabel('Town riders see before they join')
  const choices = await town.getByRole('option').allTextContents()
  expect(choices.length).toBeGreaterThan(1)
  for (const choice of choices) expect(choice).toMatch(/^Starts (in|near) \S/)
  await expect(preview).toContainText(choices[0])
  await town.selectOption({ index: 1 })
  await expect(preview).toContainText(choices[1])
  const picked = await town.inputValue()
  // My bikes is on only me (the default): riders won't see the bike, and the form says so.
  await expect(preview).toContainText('Mārtiņš Ozols')
  await expect(preview).not.toContainText('Yamaha MT-07')
  await expect(
    page.getByText('Only you see this bike: Privacy › My bikes is set to Only me.'),
  ).toBeVisible()
  await expect(preview).not.toContainText('Ulbroka fuel')
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  await page.getByRole('button', { name: 'Post ride-out' }).click()
  await expect(toastRegion(page)).toContainText('Ride-out posted')
  await expect(h1(page)).toHaveText('Ride')
  const card = page.getByRole('article').filter({ hasText: 'Cape Kolka' })
  await expect(card).toContainText('You lead')
  await expect(card).toContainText('Ulbroka fuel')
  await expect(card).toContainText('Yamaha MT-07')

  expect(server.posts).toHaveLength(1)
  const sent = server.posts[0]
  expect(sent).toMatchObject({
    destination_name: 'Cape Kolka',
    meeting_name: 'Ulbroka fuel',
    kind: 'short',
    bike_id: yamaha.id,
    visibility: 'nearby',
    pace: 'steady',
    max_riders: 6,
    start_town: picked,
  })
  expect(typeof sent.meeting_lat).toBe('number')
  expect(new Date(String(sent.departs_at)).getHours()).toBe(10)
  expect(new Date(String(sent.returns_at)).getHours()).toBe(16)
  // Only the form went to the server: nothing about where the phone is.
  expect(Object.keys(sent).sort()).toEqual(
    [
      'bike_id',
      'departs_at',
      'destination_name',
      // Null unless it is a group ride (task 10).
      'group_id',
      'kind',
      'learners_welcome',
      'max_riders',
      'meeting_lat',
      'meeting_lng',
      'meeting_name',
      'note',
      'pace',
      'returns_at',
      'start_town',
      'visibility',
    ].sort(),
  )
  expect(errors).toEqual([])
})

test('the form says what to fix, and a long ride leaves up to 60 days ahead with a return date', async ({
  page,
  context,
}) => {
  const { server } = await start(page, context)
  await page.goto('/ride')
  await page.getByRole('button', { name: 'Long' }).click()
  await page.getByRole('button', { name: 'Plan a ride' }).click()
  await expect(page.getByRole('radio', { name: /Long ride/ })).toBeChecked()

  const post = page.getByRole('button', { name: 'Post ride-out' })
  await post.click()
  await expect(page.getByRole('alert')).toHaveText(
    "Write where you're riding, up to 80 characters.",
  )
  await expect(page.getByLabel('Destination')).toBeFocused()
  await page.getByLabel('Destination').fill('Nordkapp')
  await post.click()
  await expect(page.getByRole('alert')).toHaveText('Name the meeting point, up to 80 characters.')
  await page.getByLabel('Name of the meeting point').fill('Ādaži fuel')
  await post.click()
  await expect(page.getByRole('alert')).toHaveText('Put the meeting point on the map.')
  await pickMeetingPoint(page)

  await page.getByLabel('Date').fill(dayIn(61))
  await page.getByLabel('Time', { exact: true }).fill('08:00')
  await post.click()
  await expect(page.getByRole('alert')).toHaveText('A long ride leaves within 60 days.')
  await page.getByLabel('Date').fill(dayIn(30))
  await page.getByLabel('Back on (optional)').fill(dayIn(45))
  await post.click()
  await expect(page.getByRole('alert')).toHaveText(
    "The day you're back has to be the day you leave or up to 14 days later.",
  )
  await page.getByLabel('Back on (optional)').fill(dayIn(40))
  await expect(page.locator('.ride-card--preview')).toContainText('Long ride')
  await post.click()
  await expect(toastRegion(page)).toContainText('Ride-out posted')
  const card = page.getByRole('article').filter({ hasText: 'Nordkapp' })
  await expect(card).toContainText('Long ride')
  await expect(card).toContainText('Back on')
  expect(server.posts.at(-1)).toMatchObject({ kind: 'long' })
  expect(new Date(String(server.posts.at(-1)!.returns_at)).getHours()).toBe(23)
  expect(server.posts).toHaveLength(1)
})

test('"Ride again" fills the form from a past ride; a fourth upcoming ride is refused', async ({
  page,
  context,
}) => {
  const rides = [
    rideRow('Kuldīga', {
      departs_at: new Date(Date.now() - 3 * DAY).toISOString(),
      meeting_name: 'Babīte fuel',
      pace: 'chill',
      max_riders: 4,
    }),
    rideRow('Sigulda', { departs_at: new Date(Date.now() + 2 * DAY).toISOString() }),
    rideRow('Cēsis', { departs_at: new Date(Date.now() + 3 * DAY).toISOString() }),
    rideRow('Talsi', { departs_at: new Date(Date.now() + 4 * DAY).toISOString() }),
  ]
  await start(page, context, { rides })
  await page.goto('/ride')
  const again = page.getByRole('region', { name: 'Ride again' })
  await expect(again.getByRole('listitem')).toHaveCount(1)
  await again.getByRole('button', { name: 'Ride again to Kuldīga' }).click()
  await expect(h1(page)).toHaveText('Ride again')
  await expect(page.getByLabel('Destination')).toHaveValue('Kuldīga')
  await expect(page.getByLabel('Name of the meeting point')).toHaveValue('Babīte fuel')
  await expect(page.getByText('Pin on the map')).toBeVisible()
  await expect(page.getByRole('radio', { name: /Chill/ })).toBeChecked()

  await page.getByRole('button', { name: 'Post ride-out' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    'You already have 3 ride-outs coming up. Post another once one of them has left.',
  )
  await expect(h1(page)).toHaveText('Ride again')
})

test('with one bike there is nothing to choose; the bike is still on the ride, shown as My bikes allows', async ({
  page,
  context,
}) => {
  await start(page, context, { bikes: 1, bikesVisibility: 'everyone' })
  await page.goto('/ride/new')
  const bikeRow = page.getByRole('group', { name: 'Your bike for this ride' })
  await expect(bikeRow).toContainText('Honda Africa Twin')
  await expect(page.getByRole('button', { name: 'Change the bike for this ride' })).toHaveCount(0)
  await expect(
    page.getByText('Riders who see the ride see this bike (Privacy › My bikes).'),
  ).toBeVisible()
  await expect(page.locator('.ride-card--preview')).toContainText(
    'Mārtiņš Ozols · Honda Africa Twin',
  )
})

test('a member plans a group ride from the group: only its members see it', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  const { server } = await start(page, context)
  await mockGroupsServer(page, {
    groups: [
      groupRow({
        id: 'g1',
        name: 'Gaujas līkumi',
        my_status: 'member',
        my_role: 'member',
      }),
    ],
  })
  await page.goto('/groups/g1')
  await expect(page.getByText('No rides planned yet.')).toBeVisible()
  await page.getByRole('link', { name: 'Plan a group ride' }).click()
  await expect(page).toHaveURL('/ride/new?group=g1')
  await expect(
    page.getByText('Only the members of Gaujas līkumi see it, and they join without asking.'),
  ).toBeVisible()
  await expect(page.getByRole('radio', { name: /Riders nearby/ })).toHaveCount(0)

  await page.getByLabel('Destination').fill('Koknese')
  await page.getByLabel('Name of the meeting point').fill('Ogres tilts')
  await pickMeetingPoint(page)
  await page.getByRole('button', { name: 'Tomorrow' }).click()
  await page.getByLabel('Time', { exact: true }).fill('10:00')
  await page.getByRole('button', { name: 'Post ride-out' }).click()
  await expect(toastRegion(page)).toContainText('Ride-out posted')
  await expect(page).toHaveURL('/groups/g1')
  expect(server.posts).toHaveLength(1)
  expect(server.posts[0]).toMatchObject({ visibility: 'group', group_id: 'g1' })
  expect(errors).toEqual([])
})
