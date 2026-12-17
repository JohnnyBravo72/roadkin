import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { bike, mockGarageServer } from './garageMock'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectSosOnScreen,
  expectTouchTargets,
  startInLanguage,
  toastRegion,
} from './helpers'
import { ANDRIS, BRUNO, ELINA, LAURA, mockKinServer } from './kinMock'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { mockProfileServer } from './profileMock'
import { memberRow, mockRideOutServer, rideRow, type MemberRow, type RideRow } from './rideOutMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * The leader's and the riders' views of a ride (M5 task 4; RK-100, RK-102, RK-147): requests
 * answered, the ride edited and cancelled, the meeting point moved (also after departure), who
 * has seen a change, a rider taken off, and a joined rider's "Plan changed" until Got it, with
 * Directions to the meeting point. At 390×844 in English; every language: signedInScreens.spec.ts.
 * A fake Supabase and a fake OpenFreeMap answer.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const HOUR = 3_600_000
const h1 = (page: Page) => page.getByRole('heading', { level: 1 })
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString()

async function start(
  page: Page,
  context: BrowserContext,
  { rides, members = {} }: { rides: RideRow[]; members?: Record<string, MemberRow[]> },
) {
  await fakeOpenFreeMap(context)
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols', bikes_visibility: 'everyone' })
  await mockKinServer(page, {})
  const honda = bike('Africa Twin', { manufacturer: 'Honda', type: 'adventure', is_main: true })
  const yamaha = bike('MT-07', { manufacturer: 'Yamaha', type: 'naked' })
  await mockGarageServer(page, { bikes: [honda, yamaha] })
  const server = await mockRideOutServer(page, {
    rides,
    members,
    bikes: [
      { id: honda.id, label: 'Honda Africa Twin', isMain: true },
      { id: yamaha.id, label: 'Yamaha MT-07' },
    ],
  })
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, 'en')
  await startSignedIn(page)
  return { server, honda, yamaha }
}

const ridersSection = (page: Page) => page.getByRole('region', { name: 'Riders' })

test('the leader accepts one request, declines another and takes a rider off', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  const ride = rideRow('Sigulda', { departs_at: inHours(30), rider_count: 2, max_riders: 6 })
  const { server } = await start(page, context, {
    rides: [ride],
    members: {
      [ride.id]: [
        memberRow(ELINA, { bike_model: 'BMW R 1250 GS' }),
        memberRow(ANDRIS, { status: 'requested', plan_confirmed_at: null }),
        memberRow(BRUNO, { status: 'requested', plan_confirmed_at: null }),
      ],
    },
  })
  await page.goto('/ride')
  await page.getByRole('link', { name: 'Sigulda' }).click()
  await expect(h1(page)).toHaveText('Sigulda')
  await expect(page.getByText('You lead this ride-out')).toBeVisible()
  // The leader asks nothing of their own ride.
  await expect(page.getByRole('button', { name: /Ask to join|Join ride/ })).toHaveCount(0)
  const requests = page.getByRole('region', { name: '2 riders asking to join' })
  await expect(requests.getByRole('listitem')).toHaveCount(2)
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)
  await expectSosOnScreen(page)

  await requests.getByRole('button', { name: `Accept ${ANDRIS.display_name} on the ride` }).click()
  await expect(toastRegion(page)).toContainText(
    `${ANDRIS.display_name} is in and sees the meeting point.`,
  )
  await expect(page.getByRole('region', { name: '1 rider asking to join' })).toBeVisible()
  await expect(ridersSection(page)).toContainText(ANDRIS.display_name)
  await expect(page.locator('.ride-card')).toContainText('3 of 6 riders')

  await page.getByRole('button', { name: `Decline the request from ${BRUNO.display_name}` }).click()
  await page.getByRole('button', { name: 'Tap again to decline' }).click()
  await expect(toastRegion(page)).toContainText(
    `Declined. ${BRUNO.display_name} can't ask to join this ride again.`,
  )
  await expect(page.getByRole('region', { name: /asking to join/ })).toHaveCount(0)
  await expect(ridersSection(page)).not.toContainText(BRUNO.display_name)

  // Taking a rider off: two taps, the first says what it does.
  const elina = ridersSection(page).getByRole('listitem').filter({ hasText: ELINA.display_name })
  await elina.getByRole('button', { name: `Remove ${ELINA.display_name} from the ride` }).click()
  await expect(elina).toContainText(`${ELINA.display_name} loses the meeting point at once`)
  await elina.getByRole('button', { name: 'Tap again to remove' }).click()
  await expect(toastRegion(page)).toContainText(`${ELINA.display_name} is no longer on the ride.`)
  await expect(ridersSection(page)).not.toContainText(ELINA.display_name)

  const answers = server.calls.filter((call) => call.fn === 'answer_request')
  expect(answers.map((call) => call.body)).toEqual([
    { ride_id: ride.id, rider_id: ANDRIS.id, accept: true },
    { ride_id: ride.id, rider_id: BRUNO.id, accept: false },
  ])
  expect(server.calls.find((call) => call.fn === 'remove_rider')?.body).toEqual({
    ride_id: ride.id,
    rider_id: ELINA.id,
  })
  expect(errors).toEqual([])
})

test('a new time is a plan change: the leader sees who has seen it; the ride keeps its bike', async ({
  page,
  context,
}) => {
  const ride = rideRow('Cēsis', { departs_at: inHours(30), rider_count: 3, max_riders: 4 })
  const { server, yamaha } = await start(page, context, {
    rides: [{ ...ride }],
    members: { [ride.id]: [memberRow(ELINA), memberRow(ANDRIS)] },
  })
  server.rides[0].leader_bike_id = yamaha.id
  server.rides[0].leader_bike_model = 'Yamaha MT-07'
  await page.goto(`/ride/${ride.id}`)
  // No change yet: nothing about who has seen one.
  await expect(ridersSection(page)).toContainText(ELINA.display_name)
  await expect(ridersSection(page)).not.toContainText('seen')

  await page.getByRole('link', { name: 'Edit ride-out' }).click()
  await expect(h1(page)).toHaveText('Edit ride-out')
  await expect(page.getByLabel('Destination')).toHaveValue('Cēsis')
  await expect(page.getByLabel('Name of the meeting point')).toHaveValue('Ulbroka fuel')
  await expect(page.getByRole('group', { name: 'Your bike for this ride' })).toContainText(
    'Yamaha MT-07',
  )
  // Two riders are in: the group can't be smaller than three.
  const fewer = page.getByRole('button', { name: 'Fewer riders' })
  await fewer.click()
  await expect(fewer).toBeDisabled()
  await expect(
    page.getByText('If you change the time or move the pin, riders who joined see'),
  ).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  const time = page.getByLabel('Time', { exact: true })
  const before = await time.inputValue()
  const [hours, minutes] = before.split(':').map(Number)
  const later = `${String((hours + 1) % 24).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
  await time.fill(later)
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(toastRegion(page)).toContainText('Ride-out saved')
  await expect(h1(page)).toHaveText('Cēsis')

  await expect(ridersSection(page)).toContainText('0 of 2 riders have seen the latest change.')
  await expect(ridersSection(page)).toContainText("Hasn't seen the change yet")
  expect(server.updates).toHaveLength(1)
  expect(server.updates[0]).toMatchObject({
    ride_id: ride.id,
    destination_name: 'Cēsis',
    max_riders: 3,
    bike_id: yamaha.id,
  })
  // The meeting point didn't change, so it wasn't sent.
  expect(server.calls.filter((call) => call.fn === 'move_meeting_point')).toHaveLength(0)
})

test('after departure the leader can still move the meeting point, for 12 hours', async ({
  page,
  context,
}) => {
  const ride = rideRow('Kolka', { departs_at: inHours(-2), rider_count: 2 })
  const { server } = await start(page, context, {
    rides: [ride],
    members: { [ride.id]: [memberRow(ELINA)] },
  })
  await page.goto(`/ride/${ride.id}`)
  await expect(page.getByText('This ride-out has left.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Edit ride-out' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Cancel ride-out' })).toHaveCount(0)

  await page.getByRole('link', { name: 'Move meeting point' }).click()
  await expect(h1(page)).toHaveText('Move meeting point')
  await expect(page.getByText('Moving the pin shows riders who joined')).toBeVisible()
  await page.getByRole('button', { name: 'Change the meeting point on the map' }).click()
  const picker = page.locator('.sheet .map-picker')
  await expect(picker.locator('canvas.maplibregl-canvas')).toBeVisible()
  await expect(picker.getByRole('status')).toHaveCount(0, { timeout: 20_000 })
  const box = (await picker.locator('.map-picker__frame').boundingBox())!
  await page.touchscreen.tap(box.x + box.width * 0.3, box.y + box.height * 0.3)
  await expect(page.getByText('Pin placed.')).toBeVisible()
  await page.getByRole('button', { name: 'Use this point' }).click()
  await expect(page.locator('.sheet')).not.toHaveClass(/is-open/)
  await expect(page.getByText('New pin on the map')).toBeVisible()
  await page.getByLabel('Name of the meeting point').fill('Roja harbour')
  const town = await page.getByLabel('Town riders see before they join').inputValue()
  expect(town).not.toBe('')
  await expectTouchTargets(page)
  await page.getByRole('button', { name: 'Save meeting point' }).click()
  await expect(toastRegion(page)).toContainText('Meeting point saved')
  await expect(h1(page)).toHaveText('Kolka')

  const moved = server.calls.find((call) => call.fn === 'move_meeting_point')!.body
  expect(moved).toMatchObject({ ride_id: ride.id, meeting_name: 'Roja harbour' })
  expect(moved.meeting_lat).not.toBe(56.9365)
  // The town riders see before they join went with the new pin (D73).
  expect(moved.start_town).toBe(town)
  const meeting = page.locator('.ride-meeting')
  await expect(meeting).toContainText('Roja harbour')
  await expect(meeting).toContainText(Number(moved.meeting_lat).toFixed(5))
  await expect(ridersSection(page)).toContainText('0 of 1 rider has seen the latest change.')
})

test('cancelling takes two taps and is final', async ({ page, context }) => {
  const ride = rideRow('Talsi', { departs_at: inHours(30) })
  const { server } = await start(page, context, { rides: [ride] })
  await page.goto(`/ride/${ride.id}`)
  await page.getByRole('button', { name: 'Cancel ride-out' }).click()
  await expect(page.getByText('Cancelling is final.')).toBeVisible()
  expect(server.calls.filter((call) => call.fn === 'cancel_ride_out')).toHaveLength(0)
  await page.getByRole('button', { name: 'Tap again to cancel' }).click()
  await expect(toastRegion(page)).toContainText('Ride-out cancelled.')
  await expect(page.getByText('You cancelled this ride-out.')).toBeVisible()
  await expect(page.locator('.ride-card')).toContainText('Cancelled')
  await expect(page.getByRole('link', { name: 'Move meeting point' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Edit ride-out' })).toHaveCount(0)
})

test.describe('a rider who joined, on an Android phone', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  })

  test('sees "Plan changed" until Got it, and Directions opens the maps app', async ({
    page,
    context,
  }) => {
    const errors = collectErrors(page)
    const ride = rideRow('Ventspils', {
      leader_id: LAURA.id,
      leader_name: LAURA.display_name,
      my_role: 'joined',
      rider_count: 2,
      departs_at: inHours(20),
      meeting_name: 'Ķekava fuel (Circle K)',
      plan_changed_at: inHours(-1),
      my_plan_confirmed_at: null,
    })
    const { server } = await start(page, context, { rides: [ride] })
    await page.goto('/ride')
    const card = page.getByRole('article').filter({ hasText: 'Ventspils' })
    await expect(card).toContainText('Plan changed')
    await card.getByRole('link', { name: 'Ventspils' }).click()

    const changed = page.getByRole('region', { name: 'Plan changed' })
    await expect(changed).toContainText(
      `${LAURA.display_name} changed the time or the meeting point.`,
    )
    const directions = page.getByRole('link', { name: 'Directions' })
    await expect(directions).toHaveAttribute(
      'href',
      'geo:56.936500,24.285300?q=56.936500,24.285300(%C4%B6ekava%20fuel%20Circle%20K)',
    )
    // It hands over to the maps app: no new tab to leave behind.
    await expect(directions).not.toHaveAttribute('target')
    await expect(page.getByRole('link', { name: 'Move meeting point' })).toHaveCount(0)
    await expectTouchTargets(page)
    await expectSosOnScreen(page)

    await changed.getByRole('button', { name: 'Got it' }).click()
    await expect(page.getByRole('region', { name: 'Plan changed' })).toHaveCount(0)
    await expect(page.getByText('Plan changed')).toHaveCount(0)
    expect(server.calls.find((call) => call.fn === 'confirm_plan')?.body).toEqual({
      ride_id: ride.id,
    })
    await page.goto('/ride')
    await expect(page.getByRole('article').filter({ hasText: 'Ventspils' })).not.toContainText(
      'Plan changed',
    )
    expect(errors).toEqual([])
  })
})

test('a rider who was taken off can no longer open the ride', async ({ page, context }) => {
  const ride = rideRow('Jūrmala', {
    leader_id: LAURA.id,
    leader_name: LAURA.display_name,
    my_role: 'declined',
    departs_at: inHours(5),
  })
  await start(page, context, { rides: [ride] })
  await page.goto(`/ride/${ride.id}`)
  await expect(h1(page)).toHaveText("This ride-out can't be opened")
  await expect(page.getByRole('link', { name: 'Directions' })).toHaveCount(0)
  await expect(page.getByText('Jūrmala')).toHaveCount(0)
  await expect(page.getByText('Starts in Ulbroka')).toHaveCount(0)
})
