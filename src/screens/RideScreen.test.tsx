import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import type { AuthUser } from '../lib/api/auth'
import type { Bike } from '../lib/api/garage'
import type { MyProfile } from '../lib/api/profile'
import type { RideOut } from '../lib/api/rideOuts'

// Signed in (or not) as the test decides; profile, Garage and ride-outs are faked.
const fake = vi.hoisted(() => ({ user: null as AuthUser | null }))
vi.mock('../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/auth')>()),
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    listener(fake.user)
    return () => {}
  },
}))
const profileApi = vi.hoisted(() => ({ getMyProfile: vi.fn() }))
vi.mock('../lib/api/profile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/profile')>()),
  ...profileApi,
}))
const garageApi = vi.hoisted(() => ({ getMainBike: vi.fn(), listMyBikes: vi.fn() }))
vi.mock('../lib/api/garage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/garage')>()),
  ...garageApi,
}))
const rideApi = vi.hoisted(() => ({
  myRideOuts: vi.fn(),
  postRideOut: vi.fn(),
  nearbyRideOuts: vi.fn(),
}))
vi.mock('../lib/api/rideOuts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/rideOuts')>()),
  ...rideApi,
}))
// The map picker answers at once with the point the test sets (MapLibre needs a real browser).
const picked = vi.hoisted(() => ({ point: [24.10523, 56.94961] as [number, number] }))
vi.mock('../features/map/useMapPicker', () => ({
  useMapPicker: () => (options: { onPick: (point: [number, number]) => void }) =>
    options.onPick(picked.point),
}))

const RIDER: AuthUser = { id: 'u1', email: 'rider@road.lv', providers: ['email'] }
const PROFILE: MyProfile = {
  id: 'u1',
  displayName: 'Mārtiņš',
  handle: 'martins.o',
  handleChangedAt: null,
  bikesVisibility: 'nobody',
  ridesVisibility: 'nobody',
  hideRideEnds: true,
  avatarPath: null,
  profileVisibility: 'private',
  questProgressVisibility: 'kin',
  findableBy: 'link',
  findMeAskedAt: '2026-12-02T09:00:00Z',
  ageConfirmedAt: '2026-12-02T09:00:00Z',
  directMessages: true,
}
const BIKE: Bike = {
  id: 'b1',
  manufacturer: 'Honda',
  model: 'Africa Twin',
  type: 'adventure',
  cc: 1084,
  isMain: true,
  createdAt: '2026-12-08T10:00:00Z',
  photos: [],
  odometerKm: null,
}

const HOUR = 3_600_000
const at = (hoursFromNow: number) => new Date(Date.now() + hoursFromNow * HOUR).toISOString()

function ride(id: string, extra: Partial<RideOut> = {}): RideOut {
  return {
    id,
    leaderId: 'u1',
    leaderName: 'Mārtiņš',
    leaderAvatarPath: null,
    leaderBike: 'Honda Africa Twin',
    leaderIsKin: false,
    kind: 'short',
    destination: 'Sigulda',
    departsAt: at(30),
    returnsAt: null,
    pace: 'steady',
    maxRiders: 6,
    riderCount: 1,
    learnersWelcome: false,
    note: null,
    visibility: 'nearby',
    cancelled: false,
    planChangedAt: null,
    myPlanConfirmedAt: null,
    distanceKm: null,
    myRole: 'leader',
    meetingName: 'Ulbroka fuel',
    meetingPoint: [24.2853, 56.9365],
    startTown: 'Ulbroka',
    startTownNear: false,
    ...extra,
  }
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

const titled = (name: string) => screen.findByRole('heading', { level: 1, name })

beforeEach(() => {
  fake.user = RIDER
  profileApi.getMyProfile.mockReset().mockResolvedValue({ ok: true, value: PROFILE })
  garageApi.getMainBike.mockReset().mockResolvedValue({ ok: true, value: BIKE })
  garageApi.listMyBikes.mockReset().mockResolvedValue({ ok: true, value: [BIKE] })
  rideApi.myRideOuts.mockReset().mockResolvedValue({ ok: true, value: [] })
  rideApi.postRideOut.mockReset()
  rideApi.nearbyRideOuts.mockReset().mockResolvedValue({ ok: true, value: [] })
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'geolocation')
})

/** A phone that knows where it is (or refuses to say). */
function fakeGeolocation(answer: { lat: number; lng: number } | 'denied') {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (
        success: (position: { coords: { latitude: number; longitude: number } }) => void,
        failure: (error: { code: number; PERMISSION_DENIED: number }) => void,
      ) =>
        answer === 'denied'
          ? failure({ code: 1, PERMISSION_DENIED: 1 })
          : success({ coords: { latitude: answer.lat, longitude: answer.lng } }),
    },
  })
}

describe('the Ride tab', () => {
  it('offers Plan a ride, short or long, ride-outs near you, and keeps what is coming as Soon cards', async () => {
    renderAt('/ride')
    await titled('Ride')
    expect(screen.getByRole('button', { name: 'Plan a ride' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Short (daily)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Long' })).toHaveAttribute('aria-pressed', 'false')
    const near = screen
      .getByRole('heading', { level: 2, name: 'Ride-outs near you' })
      .closest('section')!
    expect(within(near).getByRole('button', { name: 'Use my location' })).toBeVisible()
    expect(within(near).getByRole('button', { name: 'Pick an area on the map' })).toBeVisible()
    expect(near).toHaveTextContent('rounded to about 1 km')
    expect(rideApi.nearbyRideOuts).not.toHaveBeenCalled()
    for (const name of ['Record', 'Progress and challenges']) {
      const card = screen.getByRole('heading', { level: 2, name }).closest('section')!
      expect(card).toHaveTextContent('Soon')
      expect(within(card).queryByRole('button')).toBeNull()
    }
    expect(await screen.findByText(/No ride-outs yet/)).toBeVisible()
  })

  it('opens the form for the kind chosen', async () => {
    const router = renderAt('/ride')
    await titled('Ride')
    fireEvent.click(screen.getByRole('button', { name: 'Long' }))
    fireEvent.click(screen.getByRole('button', { name: 'Plan a ride' }))
    await titled('New ride-out')
    expect(router.state.location.pathname + router.state.location.search).toBe(
      '/ride/new?kind=long',
    )
    expect(screen.getByRole('radio', { name: /Long ride/ })).toBeChecked()
  })

  it("lists the rider's ride-outs to come, and Ride again for the ones led before", async () => {
    rideApi.myRideOuts.mockResolvedValue({
      ok: true,
      value: [
        ride('led', { destination: 'Cape Kolka', kind: 'long', returnsAt: at(30 + 24 * 5) }),
        ride('asked', {
          destination: 'Cēsis',
          leaderId: 'u2',
          leaderName: 'Elīna',
          myRole: 'requested',
          meetingName: null,
          departsAt: at(5),
        }),
        ride('gone', { destination: 'Talsi', leaderId: 'u2', myRole: 'declined' }),
        ride('past', { destination: 'Kuldīga', departsAt: at(-48) }),
        ride('past2', { destination: 'Kuldīga', departsAt: at(-24 * 7) }),
      ],
    })
    const router = renderAt('/ride')
    const mine = (await screen.findByRole('heading', { level: 2, name: 'Your ride-outs' })).closest(
      'section',
    )!
    const cards = within(mine).getAllByRole('article')
    expect(cards.map((card) => within(card).getByRole('heading').textContent)).toEqual([
      'Cēsis',
      'Cape Kolka',
    ])
    expect(cards[0]).toHaveTextContent('Asked to join')
    expect(cards[0]).toHaveTextContent('Starts in Ulbroka')
    expect(cards[1]).toHaveTextContent('You lead')
    expect(cards[1]).toHaveTextContent('Long ride')
    expect(cards[1]).toHaveTextContent('Ulbroka fuel')
    expect(cards[1]).toHaveTextContent('Honda Africa Twin')

    const again = screen.getByRole('heading', { level: 2, name: 'Ride again' }).closest('section')!
    const rows = within(again).getAllByRole('listitem')
    expect(rows).toHaveLength(1)
    fireEvent.click(within(again).getByRole('button', { name: 'Ride again to Kuldīga' }))
    await titled('Ride again')
    expect(router.state.location.search).toBe('?again=past')
    expect(screen.getByLabelText('Destination')).toHaveValue('Kuldīga')
  })

  it('says when the ride-outs could not load, and tries again', async () => {
    rideApi.myRideOuts.mockResolvedValueOnce({ ok: false, error: 'network' })
    renderAt('/ride')
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })))
    expect(await screen.findByText(/No ride-outs yet/)).toBeVisible()
    expect(rideApi.myRideOuts).toHaveBeenCalledTimes(2)
  })

  it("links each of the rider's ride-outs to its page", async () => {
    rideApi.myRideOuts.mockResolvedValue({ ok: true, value: [ride('led')] })
    const router = renderAt('/ride')
    fireEvent.click(await screen.findByRole('link', { name: 'Sigulda' }))
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/ride/led'))
  })

  it("looks from the phone's position rounded to about 1 km, and keeps nothing", async () => {
    fakeGeolocation({ lat: 56.94961, lng: 24.10523 })
    rideApi.nearbyRideOuts.mockResolvedValue({
      ok: true,
      value: [
        ride('far', {
          destination: 'Liepāja',
          leaderId: 'u3',
          leaderName: 'Ilze',
          leaderBike: null,
          leaderIsKin: true,
          myRole: null,
          meetingName: null,
          meetingPoint: null,
          distanceKm: 182,
        }),
        ride('near', {
          destination: 'Jūrmala',
          leaderId: 'u4',
          leaderName: 'Pēteris',
          leaderBike: null,
          myRole: null,
          meetingName: null,
          meetingPoint: null,
          distanceKm: 0,
        }),
      ],
    })
    renderAt('/ride')
    fireEvent.click(await screen.findByRole('button', { name: 'Use my location' }))
    const near = screen
      .getByRole('heading', { level: 2, name: 'Ride-outs near you' })
      .closest('section')!
    const cards = await within(near).findAllByRole('article')
    expect(rideApi.nearbyRideOuts).toHaveBeenCalledWith({ lat: 56.95, lng: 24.11 })
    expect(near).toHaveTextContent('Near you, rounded to about 1 km')
    // The database's order: the friend's ride first, wherever it meets.
    expect(cards.map((card) => within(card).getByRole('heading').textContent)).toEqual([
      'Liepāja',
      'Jūrmala',
    ])
    expect(cards[0]).toHaveTextContent("Friend's ride")
    expect(cards[0]).toHaveTextContent('About 182 km away')
    expect(cards[0]).toHaveTextContent('Starts in Ulbroka')
    expect(cards[1]).toHaveTextContent('Less than 1 km away')
    expect(within(cards[1]).getByRole('link', { name: 'Jūrmala' })).toHaveAttribute(
      'href',
      '/ride/near',
    )
    // Neither the position nor its rounded form is kept anywhere on the phone.
    const kept = [localStorage, sessionStorage]
      .flatMap((storage) => Object.keys(storage).map((key) => storage.getItem(key)))
      .join('\n')
    expect(kept).not.toMatch(/56\.9|24\.1/)
  })

  it('offers the map when location is refused, and keeps the picked area (rounded) on the phone', async () => {
    fakeGeolocation('denied')
    renderAt('/ride')
    fireEvent.click(await screen.findByRole('button', { name: 'Use my location' }))
    expect(
      await screen.findByText('Location is off for RoadKin. Pick an area on the map instead.'),
    ).toHaveAttribute('role', 'status')
    expect(rideApi.nearbyRideOuts).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Pick an area on the map' }))
    expect(
      await screen.findByText(
        'No ride-outs near here right now. Post one, or look in another area.',
      ),
    ).toBeVisible()
    expect(rideApi.nearbyRideOuts).toHaveBeenCalledWith({ lat: 56.95, lng: 24.11 })
    expect(screen.getByText('Near the area you picked')).toBeVisible()
    expect(JSON.parse(localStorage.getItem('roadkin.rideArea')!)).toEqual({
      rider: 'u1',
      lat: 56.95,
      lng: 24.11,
    })
  })

  it('opens on the area picked before, without asking for the location', async () => {
    localStorage.setItem(
      'roadkin.rideArea',
      JSON.stringify({ rider: 'u1', lat: 57.31, lng: 25.27 }),
    )
    renderAt('/ride')
    expect(await screen.findByText('Near the area you picked')).toBeVisible()
    expect(rideApi.nearbyRideOuts).toHaveBeenCalledWith({ lat: 57.31, lng: 25.27 })
    expect(screen.getByRole('button', { name: 'Use my location' })).toBeVisible()
  })

  it("never uses another account's area", async () => {
    localStorage.setItem(
      'roadkin.rideArea',
      JSON.stringify({ rider: 'u9', lat: 57.31, lng: 25.27 }),
    )
    renderAt('/ride')
    expect(await screen.findByRole('button', { name: 'Pick an area on the map' })).toBeVisible()
    expect(rideApi.nearbyRideOuts).not.toHaveBeenCalled()
  })

  it('shows a guest Plan a ride, without their ride-outs', async () => {
    fake.user = null
    renderAt('/ride')
    await titled('Ride')
    expect(screen.getByRole('button', { name: 'Plan a ride' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Your ride-outs' })).toBeNull()
    expect(screen.getByText('Sign in to see ride-outs near you and ask to join.')).toBeVisible()
    expect(rideApi.myRideOuts).not.toHaveBeenCalled()
    expect(rideApi.nearbyRideOuts).not.toHaveBeenCalled()
  })
})
