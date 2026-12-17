import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { bike, mockGarageServer } from './garageMock'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectSosOnScreen,
  LANGUAGE_CODES,
  startInLanguage,
  text,
  toastRegion,
} from './helpers'
import { ANDRIS, BRUNO, ELINA, LAURA, mockKinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { memberRow, mockRideOutServer, rideRow, type MemberRow, type RideRow } from './rideOutMock'
import { currentToken, expireSession, mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * Ride-outs arrive live (M5 task 5, D74): what another rider does shows on the open screen and as
 * a toast on any screen; after a locked phone or no network the app reads its rides once and says
 * what it missed in one toast; a ride the rider was taken off (the same after a block) can't be
 * opened. A fake Supabase answers and a fake Realtime sends the empty signal. Who is told is the
 * database's rule: supabase/tests/ride_outs_live.test.sql.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const h1 = (page: Page) => page.getByRole('heading', { level: 1 })
const toast = (page: Page) => toastRegion(page).locator('.toast.is-on')
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()

async function start(
  page: Page,
  { rides, members = {} }: { rides: RideRow[]; members?: Record<string, MemberRow[]> },
  lang = 'en',
) {
  const auth = await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  await mockKinServer(page, {})
  await mockGarageServer(page, { bikes: [bike('Africa Twin', { is_main: true })] })
  const server = await mockRideOutServer(page, { rides, members })
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)

  const reads = (fn: string) => server.calls.filter((call) => call.fn === fn).length
  return {
    server,
    auth,
    realtime: auth.realtime,
    reads,
    /** Opens a screen and waits until the phone knows its rides and listens. */
    open: async (path: string) => {
      const before = { reads: reads('my_ride_states'), joins: auth.realtime.joins.length }
      await page.goto(path)
      await expect.poll(() => reads('my_ride_states')).toBeGreaterThan(before.reads)
      await expect.poll(() => auth.realtime.joins.length).toBeGreaterThan(before.joins)
      await expect(h1(page)).toBeVisible()
    },
    /** The database's signal: something changed. */
    signal: () => expect.poll(() => auth.realtime.rideChanged(RIDER.id)).toBe(true),
  }
}

/** Locks or unlocks the phone, as the page sees it. */
async function screenIs(page: Page, visibility: 'hidden' | 'visible') {
  await page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  }, visibility)
}

/** The phone sleeps: locked, no network, its connection broken. */
async function sleep(page: Page, context: BrowserContext, drop: () => Promise<void>) {
  await screenIs(page, 'hidden')
  await context.setOffline(true)
  await drop()
}

async function wake(page: Page, context: BrowserContext) {
  await screenIs(page, 'visible')
  await context.setOffline(false)
}

test('the leader sees requests, a friend who joins, "Got it" and a rider who leaves as they happen', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const ride = rideRow('Sigulda', {
    departs_at: inHours(30),
    rider_count: 2,
    plan_changed_at: inHours(-1),
  })
  const elina = memberRow(ELINA, { plan_confirmed_at: null })
  const { server, open, signal } = await start(page, {
    rides: [ride],
    members: { [ride.id]: [elina] },
  })

  // On another screen: the toast.
  await open('/garage')
  server.members[ride.id].push(memberRow(BRUNO, { status: 'requested', plan_confirmed_at: null }))
  await signal()
  await expect(toast(page)).toHaveText('New request to join: Sigulda')

  // On the ride's page: the page itself too.
  await open(`/ride/${ride.id}`)
  await expect(page.getByText('1 rider asking to join')).toBeVisible()
  server.members[ride.id].push(memberRow(ANDRIS, { status: 'requested', plan_confirmed_at: null }))
  await signal()
  await expect(page.getByText('2 riders asking to join')).toBeVisible()
  await expect(toast(page)).toHaveText('New request to join: Sigulda')

  server.members[ride.id].push(memberRow(LAURA, { is_kin: true }))
  ride.rider_count = 3
  await signal()
  await expect(toast(page)).toHaveText('A rider joined: Sigulda')
  const riders = page.getByRole('region', { name: 'Riders' })
  await expect(riders.getByText(LAURA.display_name)).toBeVisible()
  await expect(page.getByText('1 of 2 riders have seen the latest change.')).toBeVisible()

  // "Got it" shows on the page, without a toast.
  await expect(toast(page)).toHaveCount(0)
  elina.plan_confirmed_at = inHours(0)
  await signal()
  await expect(page.getByText('2 of 2 riders have seen the latest change.')).toBeVisible()
  await expect(toast(page)).toHaveCount(0)

  server.members[ride.id].find((member) => member.rider_id === LAURA.id)!.status = 'left'
  ride.rider_count = 2
  await signal()
  await expect(toast(page)).toHaveText('A rider left: Sigulda')
  await expect(riders.getByText(LAURA.display_name)).toHaveCount(0)
  expect(errors).toEqual([])
})

test("the leader's own answer brings no second toast", async ({ page }) => {
  const ride = rideRow('Sigulda', { departs_at: inHours(30) })
  const { open, signal, reads } = await start(page, {
    rides: [ride],
    members: { [ride.id]: [memberRow(BRUNO, { status: 'requested', plan_confirmed_at: null })] },
  })
  await open(`/ride/${ride.id}`)
  const before = reads('my_ride_states')
  await page.getByRole('button', { name: `Accept ${BRUNO.display_name} on the ride` }).click()
  await expect(toast(page)).toHaveText(`${BRUNO.display_name} is in and sees the meeting point.`)
  await signal()
  await expect.poll(() => reads('my_ride_states')).toBeGreaterThan(before)
  await expect(toast(page)).not.toContainText('A rider joined')
})

test('a rider sees that they were accepted, a new plan and a cancelled ride as they happen', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const ride = rideRow('Cēsis', {
    leader_id: ELINA.id,
    leader_name: ELINA.display_name,
    my_role: 'requested',
    departs_at: inHours(30),
  })
  const { open, signal } = await start(page, { rides: [ride] })
  await open(`/ride/${ride.id}`)
  await expect(page.getByRole('button', { name: 'Withdraw request' })).toBeVisible()

  ride.my_role = 'joined'
  ride.my_plan_confirmed_at = inHours(0)
  ride.rider_count = 2
  await signal()
  await expect(toast(page)).toHaveText("You're in: Cēsis")
  await expect(page.getByRole('link', { name: 'Directions' })).toBeVisible()

  ride.plan_changed_at = inHours(0)
  ride.my_plan_confirmed_at = null
  ride.meeting_name = 'Berģi fuel'
  await signal()
  await expect(toast(page)).toHaveText('Plan changed: Cēsis')
  await expect(page.getByText('Berģi fuel').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Got it' })).toBeVisible()

  ride.status = 'cancelled'
  await signal()
  await expect(toast(page)).toHaveText('Ride-out cancelled: Cēsis')
  await expect(page.getByText('This ride-out was cancelled.')).toBeVisible()
  expect(errors).toEqual([])
})

test('a declined request is told by the page alone, and the ride leaves the Ride tab', async ({
  page,
}) => {
  const ride = rideRow('Cēsis', {
    leader_id: ELINA.id,
    leader_name: ELINA.display_name,
    my_role: 'requested',
    departs_at: inHours(30),
  })
  const { open, signal } = await start(page, { rides: [ride] })
  await open('/ride')
  await expect(page.getByRole('link', { name: 'Cēsis' })).toBeVisible()
  await page.getByRole('link', { name: 'Cēsis' }).click()
  await expect(h1(page)).toHaveText('Cēsis')
  ride.my_role = 'declined'
  await signal()
  await expect(h1(page)).toHaveText("This ride-out can't be opened")
  await expect(toast(page)).toHaveCount(0)
  await page.getByRole('link', { name: 'Go to the Ride tab' }).click()
  await expect(page.getByText('Riding to')).toHaveCount(0)
})

for (const lang of LANGUAGE_CODES) {
  test.describe(`after a locked phone, in ${lang}`, () => {
    test.use({ viewport: { width: 375, height: 667 } })

    test('removed and asked while it slept: the rides are read once, and one toast names the removal', async ({
      page,
      context,
    }) => {
      const errors = collectErrors(page)
      const own = rideRow('Sigulda', { departs_at: inHours(50) })
      const joined = rideRow('Līgatnes dabas takas un Āraišu ezerpils', {
        leader_id: ELINA.id,
        leader_name: ELINA.display_name,
        my_role: 'joined',
        departs_at: inHours(20),
      })
      const { server, realtime, open, reads } = await start(page, { rides: [own, joined] }, lang)
      await open(`/ride/${joined.id}`)
      await expect(h1(page)).toHaveText(joined.destination_name)
      const before = { states: reads('my_ride_states'), page: reads('ride_out') }

      await sleep(page, context, realtime.drop)
      joined.my_role = 'declined'
      server.members[own.id] = [
        memberRow(BRUNO, { status: 'requested', plan_confirmed_at: null }),
        memberRow(ANDRIS, { status: 'requested', plan_confirmed_at: null }),
      ]
      await wake(page, context)

      const removed = text(lang, 'rideOut.live.removed').replace(
        '{{destination}}',
        joined.destination_name,
      )
      const more = text(lang, 'rideOut.live.more_other').replace('{{count}}', '2')
      await expect(toast(page)).toHaveText(`${removed} ${more}`)
      await expect(h1(page)).toHaveText(text(lang, 'rideOut.page.unavailable'))

      // Whole on the screen, below the SOS pill.
      const box = (await toast(page).boundingBox())!
      const region = (await toastRegion(page).boundingBox())!
      const pill = (await page.locator('button.sos').boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(375)
      expect(box.y).toBeGreaterThanOrEqual(pill.y + pill.height)
      expect(box.y + box.height).toBeLessThanOrEqual(region.y + region.height)
      await expectNoHorizontalOverflow(page)

      // Still there after an ordinary toast would have gone, then gone for good.
      await page.waitForTimeout(3500)
      await expect(toast(page)).toHaveText(`${removed} ${more}`)
      await expect(toast(page)).toHaveCount(0)
      expect(reads('my_ride_states')).toBe(before.states + 1)
      expect(reads('ride_out')).toBe(before.page + 1)
      await expectSosOnScreen(page)
      expect(errors).toEqual([])
    })
  })
}

test('a channel the server closed when the sign-in ran out is opened again', async ({ page }) => {
  const ride = rideRow('Sigulda', {
    leader_id: ELINA.id,
    leader_name: ELINA.display_name,
    my_role: 'joined',
    departs_at: inHours(30),
  })
  const { realtime, open, reads, signal } = await start(page, { rides: [ride] })
  await open('/')
  const joins = realtime.joins.length
  expect(realtime.close(RIDER.id)).toBe(true)
  expect(realtime.rideChanged(RIDER.id)).toBe(false)

  // Taken off the ride while nobody listened: said once the channel is back.
  ride.my_role = 'declined'
  await expect.poll(() => realtime.joins.length).toBe(joins + 1)
  await expect(toast(page)).toHaveText("You're no longer on this ride-out: Sigulda")

  // And it is heard again.
  ride.my_role = 'joined'
  const before = reads('my_ride_states')
  await signal()
  await expect.poll(() => reads('my_ride_states')).toBe(before + 1)
  ride.status = 'cancelled'
  await signal()
  await expect(toast(page)).toHaveText('Ride-out cancelled: Sigulda')
})

test('the closed channel is joined with a new token, never with the one that ran out', async ({
  page,
}) => {
  const { auth, realtime, open } = await start(page, { rides: [] })
  await open('/')
  const ranOut = await expireSession(page)
  expect(realtime.joins.at(-1)?.payload.access_token).toBe(ranOut)

  const joins = realtime.joins.length
  expect(realtime.close(RIDER.id)).toBe(true)
  await expect.poll(() => realtime.joins.length).toBe(joins + 1)
  expect(auth.calls('token:refresh_token')).toHaveLength(1)
  const fresh = await currentToken(page)
  expect(fresh).not.toBe(ranOut)
  expect(realtime.joins.at(-1)?.payload.access_token).toBe(fresh)
})

test('several changes without a removal or a cancellation are counted', async ({
  page,
  context,
}) => {
  const ride = rideRow('Sigulda', { departs_at: inHours(50) })
  const { server, realtime, open } = await start(page, { rides: [ride] })
  await open('/')
  await sleep(page, context, realtime.drop)
  server.members[ride.id] = [BRUNO, ANDRIS, LAURA].map((rider) =>
    memberRow(rider, { status: 'requested', plan_confirmed_at: null }),
  )
  await wake(page, context)
  await expect(toast(page)).toHaveText('3 changes to your ride-outs')
})

test('a ride cancelled while the app was closed is said at the next start, once', async ({
  page,
}) => {
  const ride = rideRow('Cēsis', {
    leader_id: ELINA.id,
    leader_name: ELINA.display_name,
    my_role: 'joined',
    departs_at: inHours(30),
  })
  const { server, open } = await start(page, { rides: [ride] })
  await open('/')
  // The leader deleted their account: the ride is gone altogether.
  server.rides.splice(0, 1)
  await open('/garage')
  await expect(toast(page)).toHaveText('Ride-out cancelled: Cēsis')
  await open('/')
  await expect(toast(page)).toHaveCount(0)
})

test('the list on the Ride tab stays on screen while it is read again, also when that fails', async ({
  page,
}) => {
  const ride = rideRow('Cēsis', {
    leader_id: ELINA.id,
    leader_name: ELINA.display_name,
    my_role: 'joined',
    departs_at: inHours(30),
  })
  const { open, signal, reads } = await start(page, { rides: [ride] })
  await open('/ride')
  const card = page.getByRole('link', { name: 'Cēsis' })
  await expect(card).toBeVisible()
  await page.route('**/rest/v1/rpc/my_ride_outs', (route) =>
    route.request().method() === 'OPTIONS' ? route.fallback() : route.abort(),
  )
  const before = reads('my_ride_states')
  await signal()
  await expect.poll(() => reads('my_ride_states')).toBeGreaterThan(before)
  await page.waitForTimeout(500)
  await expect(card).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
})
