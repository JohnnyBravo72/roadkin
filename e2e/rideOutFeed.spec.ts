import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { bike, mockGarageServer } from './garageMock'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectTabLabelsFit,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
  toastRegion,
} from './helpers'
import { BRUNO, ELINA, LAURA, mockKinServer, type KinServer } from './kinMock'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { mockProfileServer } from './profileMock'
import {
  memberRow,
  mockRideOutServer,
  rideRow,
  type MemberRow,
  type RideOutServer,
  type RideRow,
} from './rideOutMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * Ride-outs near you, a ride's page, joining and shared links (M5 task 3; RK-146, RK-147, RK-170;
 * D68), at 390×844. The position the feed uses is rounded to about 1 km and travels only in a
 * request's body: never in an address, never kept on the phone (a picked area is, rounded).
 * Every language: signedInScreens.spec.ts. A fake Supabase and a fake OpenFreeMap answer.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const DAY = 86_400_000
const h1 = (page: Page) => page.getByRole('heading', { level: 1 })
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString()

/** Where the phone is: Riga's old town. Rounded: 56.95, 24.11. */
const PHONE = { latitude: 56.94961, longitude: 24.10523 }

/** Laura's ride for everyone: Bruno has joined, one more rider the reader may not see. */
const CESIS = rideRow('Cēsis pils', {
  leader_id: LAURA.id,
  leader_name: LAURA.display_name,
  leader_bike_model: null,
  visibility: 'everyone',
  my_role: null,
  rider_count: 3,
  distance_km: 14,
  departs_at: inDays(1),
  note: 'Coffee in Līgatne.',
})
/** A friend's ride far away: first in the feed all the same. */
const LIEPAJA = rideRow('Liepāja', {
  leader_id: ELINA.id,
  leader_name: ELINA.display_name,
  leader_is_kin: true,
  visibility: 'kin',
  my_role: null,
  distance_km: 182,
  departs_at: inDays(3),
})
/** Laura's full ride. */
const TALSI = rideRow('Talsi', {
  leader_id: LAURA.id,
  leader_name: LAURA.display_name,
  visibility: 'nearby',
  my_role: null,
  rider_count: 4,
  max_riders: 4,
  distance_km: 31,
  departs_at: inDays(2),
})
/** The rider's own ride: never in their feed. */
const OWN = rideRow('Kolka', { departs_at: inDays(4) })

const MEMBERS: Record<string, MemberRow[]> = {
  [CESIS.id]: [memberRow(BRUNO, { bike_model: 'Yamaha MT-07' })],
}

interface Started {
  rides: RideOutServer
  kin: KinServer
  honda: { id: string }
  yamaha: { id: string }
  /** Every address the page asked for. */
  urls: string[]
}

async function start(
  page: Page,
  context: BrowserContext,
  { signedIn = true, rides = [CESIS, LIEPAJA, TALSI, OWN] as RideRow[], lang = 'en' } = {},
): Promise<Started> {
  await fakeOpenFreeMap(context)
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  const kin = await mockKinServer(page, {})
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
  await mockGarageServer(page, { bikes: [honda, yamaha] })
  const server = await mockRideOutServer(page, {
    // Fresh copies: the server changes them as the rider joins and leaves.
    rides: rides.map((ride) => ({ ...ride })),
    members: MEMBERS,
    bikes: [
      { id: honda.id, label: 'Honda Africa Twin', isMain: true },
      { id: yamaha.id, label: 'Yamaha MT-07' },
    ],
  })
  const urls: string[] = []
  page.on('request', (request) => urls.push(request.url()))
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  if (signedIn) await startSignedIn(page)
  return { rides: server, kin, honda, yamaha, urls }
}

/** Everything the app keeps on the phone, except the session (a token, not the rider's data). */
const keptOnPhone = (page: Page) =>
  page.evaluate(() =>
    [localStorage, sessionStorage]
      .flatMap((storage) =>
        Object.keys(storage)
          .filter((key) => !key.startsWith('sb-'))
          .map((key) => `${key}=${storage.getItem(key)}`),
      )
      .join('\n'),
  )

const feed = (page: Page) => page.getByRole('region', { name: 'Ride-outs near you' })

test("ride-outs near you: a friend's far ride first; the position rounded, only in the request body", async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(PHONE)
  const { rides, urls } = await start(page, context)
  await page.goto('/ride')

  // Location already allowed: the feed looks from the phone without asking.
  const cards = feed(page).getByRole('article')
  await expect(cards).toHaveCount(3)
  await expect(feed(page)).toContainText('Near you, rounded to about 1 km')
  await expect(cards.nth(0)).toContainText('Liepāja')
  await expect(cards.nth(0)).toContainText("Friend's ride")
  await expect(cards.nth(0)).toContainText('About 182 km away')
  await expect(cards.nth(1)).toContainText('Cēsis pils')
  await expect(cards.nth(1)).toContainText('About 14 km away')
  await expect(cards.nth(1)).toContainText('Meeting point shown to riders who join')
  await expect(cards.nth(2)).toContainText('Talsi')
  await expect(feed(page)).not.toContainText('Kolka')
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  // (The dev server's StrictMode asks twice; every ask is the same.)
  const asked = rides.calls.filter((call) => call.fn === 'nearby_ride_outs')
  expect(asked.length).toBeGreaterThan(0)
  for (const call of asked) expect(call.body).toEqual({ lat: 56.95, lng: 24.11, radius_km: 50 })
  // In no address the page asked for, rounded or not; and nothing kept on the phone.
  expect(urls.filter((url) => /56\.9|24\.1/.test(decodeURIComponent(url)))).toEqual([])
  expect(await keptOnPhone(page)).not.toMatch(/56\.9|24\.1/)

  // A card opens its ride.
  await cards.nth(1).getByRole('link', { name: 'Cēsis pils' }).click()
  await expect(h1(page)).toHaveText('Cēsis pils')
  expect(errors).toEqual([])
})

test('location refused: an area picked on the map is used, rounded, and kept on the phone', async ({
  page,
  context,
}) => {
  const { rides, urls } = await start(page, context)
  await page.goto('/ride')
  await expect(feed(page)).toContainText('rounded to about 1 km')
  expect(rides.calls.filter((call) => call.fn === 'nearby_ride_outs')).toEqual([])

  // The browser refuses: no permission was granted.
  await feed(page).getByRole('button', { name: 'Use my location' }).click()
  await expect(feed(page)).toContainText(
    'Location is off for RoadKin. Pick an area on the map instead.',
  )

  await feed(page).getByRole('button', { name: 'Pick an area on the map' }).click()
  const picker = page.locator('.sheet .map-picker')
  await expect(picker.getByRole('heading', { name: 'Where to look for ride-outs' })).toBeVisible()
  await expect(picker.locator('canvas.maplibregl-canvas')).toBeVisible()
  await expect(picker.getByRole('status')).toHaveCount(0, { timeout: 20_000 })
  const box = (await picker.locator('.map-picker__frame').boundingBox())!
  await page.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.5)
  await page.getByRole('button', { name: 'Use this point' }).click()
  await expect(page.locator('.sheet')).not.toHaveClass(/is-open/)

  await expect(feed(page)).toContainText('Near the area you picked')
  await expect(feed(page).getByRole('article')).toHaveCount(3)
  const asked = rides.calls.filter((call) => call.fn === 'nearby_ride_outs')
  expect(new Set(asked.map((call) => JSON.stringify(call.body))).size).toBe(1)
  const { lat, lng, radius_km } = asked[0].body as { lat: number; lng: number; radius_km: number }
  expect(radius_km).toBe(50)
  // Rounded to 0.01°, inside Latvia's map.
  expect(Math.round(lat * 100) / 100).toBe(lat)
  expect(Math.round(lng * 100) / 100).toBe(lng)
  expect(lat).toBeGreaterThan(55)
  expect(lat).toBeLessThan(59)
  expect(urls.filter((url) => url.includes(String(lat)) || url.includes(String(lng)))).toEqual([])
  // The picked area stays on the phone, rounded, with the rider's id.
  expect(await page.evaluate(() => localStorage.getItem('roadkin.rideArea'))).toBe(
    JSON.stringify({ rider: RIDER.id, lat, lng }),
  )

  // Next time the feed opens on it.
  await page.reload()
  await expect(feed(page)).toContainText('Near the area you picked')
  await expect(feed(page).getByRole('article')).toHaveCount(3)
})

test('a rider asks to join on the bike picked, withdraws, adds a rider as a friend, joins a friend’s ride at once, and finds a full one full', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  const { rides, kin, honda, yamaha } = await start(page, context)
  await page.goto(`/ride/${CESIS.id}`)
  await expect(h1(page)).toHaveText('Cēsis pils')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
  await expect(page.getByText('Coffee in Līgatne.')).toBeVisible()
  await expect(page.getByText('Meeting point shown to riders who join')).toBeVisible()

  const riders = page.getByRole('region', { name: 'Riders' })
  await expect(riders.getByRole('listitem')).toHaveCount(2)
  await expect(riders.getByRole('listitem').nth(0)).toContainText(LAURA.display_name)
  await expect(riders.getByRole('listitem').nth(0)).toContainText('Leads the ride')
  await expect(riders.getByRole('listitem').nth(1)).toContainText('Yamaha MT-07')
  await expect(riders).toContainText('+1 more rider')
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  // Ask, on the Yamaha.
  await page.getByRole('button', { name: 'Ask to join' }).click()
  const sheet = page.getByRole('dialog', { name: 'Which bike today?' })
  await sheet.getByRole('button', { name: /Yamaha MT-07/ }).click()
  await expect(toastRegion(page)).toContainText(`Asked to join. ${LAURA.display_name} decides.`)
  await expect(page.getByText(`Asked to join. Waiting for ${LAURA.display_name}.`)).toBeVisible()
  expect(rides.calls.find((call) => call.fn === 'request_to_join')?.body).toEqual({
    ride_id: CESIS.id,
    bike_id: yamaha.id,
  })

  // Withdraw: two taps.
  await page.getByRole('button', { name: 'Withdraw request' }).click()
  await page.getByRole('button', { name: 'Tap again to withdraw' }).click()
  await expect(toastRegion(page)).toContainText('Request withdrawn.')
  await expect(page.getByRole('button', { name: 'Ask to join' })).toBeVisible()

  // Add friend from the rider list.
  await riders.getByRole('button', { name: `Add ${BRUNO.display_name} as a friend` }).click()
  await expect(toastRegion(page)).toContainText(`Request sent to ${BRUNO.display_name}.`)
  await expect(riders.getByRole('listitem').nth(1)).toContainText('Request sent')
  expect(kin.calls.find((call) => call.fn === 'send_kin_request')?.body).toEqual({
    rider: BRUNO.id,
  })

  // A friend's friends-only ride: in at once, and the meeting place shows.
  await page.goto(`/ride/${LIEPAJA.id}`)
  await expect(page.getByRole('region', { name: 'Share this ride' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Join ride' }).click()
  await page
    .getByRole('dialog', { name: 'Which bike today?' })
    .getByRole('button', { name: /Honda Africa Twin/ })
    .click()
  await expect(toastRegion(page)).toContainText("You're in.")
  // Once in, the meeting place is on the ride's card and in the Meeting point card, with Directions.
  await expect(page.getByRole('article').getByText('Ulbroka fuel')).toBeVisible()
  const meeting = page.getByRole('region', { name: 'Meeting point' })
  await expect(meeting).toContainText('Ulbroka fuel')
  await expect(meeting.getByRole('link', { name: 'Directions' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Leave this ride' })).toBeVisible()
  expect(rides.calls.filter((call) => call.fn === 'request_to_join').at(-1)?.body).toEqual({
    ride_id: LIEPAJA.id,
    bike_id: honda.id,
  })

  // A full ride.
  await page.goto(`/ride/${TALSI.id}`)
  await expect(page.getByText('Full: every place is taken.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ask to join' })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a shared link opens the ride for a rider; Copy link gives the app root with the id', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await start(page, context)
  await page.goto(`/?ride=${CESIS.id}`)
  await expect(page).toHaveURL(new RegExp(`/ride/${CESIS.id}$`))
  await expect(h1(page)).toHaveText('Cēsis pils')
  await expect(page.getByRole('button', { name: 'Ask to join' })).toBeVisible()

  await page.getByRole('button', { name: 'Copy link' }).click()
  await expect(toastRegion(page)).toContainText('Link copied.')
  const origin = new URL(page.url()).origin
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `${origin}/?ride=${CESIS.id}`,
  )
  // Back goes to the Ride tab, not to the link.
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(h1(page)).toHaveText('Ride')
})

test('a visitor sees the link preview, kept out of search engines; after Sign in they land on the ride', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  const findable = rideRow('Ventspils', {
    leader_id: LAURA.id,
    leader_name: LAURA.display_name,
    leader_findable: true,
    visibility: 'everyone',
    my_role: null,
  })
  const { rides } = await start(page, context, {
    signedIn: false,
    rides: [CESIS, findable],
  })
  await page.goto(`/?ride=${CESIS.id}`)
  await expect(page).toHaveURL(new RegExp(`/ride/${CESIS.id}$`))
  await expect(h1(page)).toHaveText('Cēsis pils')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
  // Laura isn't findable by name: no name at all.
  await expect(page.getByText('A RoadKin rider')).toBeVisible()
  await expect(page.getByText(LAURA.display_name)).toHaveCount(0)
  await expect(page.getByText('Meeting point shown to riders who join')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Riders' })).toHaveCount(0)
  expect([...new Set(rides.calls.map((call) => call.fn))]).toEqual(['public_ride_out'])
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  await page.getByRole('button', { name: 'Sign in or create account' }).click()
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(RIDER.email)
  await page.getByLabel('Password', { exact: true }).fill('right-password')
  await page.getByRole('button', { name: 'Sign in & ride' }).click()
  await expect(page).toHaveURL(new RegExp(`/ride/${CESIS.id}$`))
  await expect(page.getByRole('button', { name: 'Ask to join' })).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('roadkin.pendingRide'))).toBeNull()

  // A leader who is findable by name: their first name only.
  await page.context().clearCookies()
  await page.evaluate(() => localStorage.clear())
  await page.goto(`/?ride=${findable.id}`)
  await expect(h1(page)).toHaveText('Ventspils')
  await expect(page.getByText('Laura', { exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

for (const lang of LANGUAGE_CODES) {
  test(`the link preview in ${lang}: no console errors, words fit, 44 px touch targets`, async ({
    page,
    context,
  }) => {
    const errors = collectErrors(page)
    await start(page, context, { signedIn: false, lang })
    await page.goto(`/?ride=${CESIS.id}`)
    await expect(h1(page)).toHaveText('Cēsis pils')
    await expect(page.getByText(text(lang, 'rideOut.card.aRider'))).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await page.evaluate(() => document.fonts.ready)
    await expectNoHorizontalOverflow(page)
    await expectWordsFit(page)
    await expectTouchTargets(page)
    await expectTabLabelsFit(page)
    expect(errors).toEqual([])
  })
}
