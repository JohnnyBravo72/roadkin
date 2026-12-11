import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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
const rideApi = vi.hoisted(() => ({ myRideOuts: vi.fn(), postRideOut: vi.fn() }))
vi.mock('../lib/api/rideOuts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/rideOuts')>()),
  ...rideApi,
}))

const RIDER: AuthUser = { id: 'u1', email: 'rider@road.lv', providers: ['email'] }
const PROFILE: MyProfile = {
  id: 'u1',
  displayName: 'Mārtiņš',
  handle: 'martins.o',
  handleChangedAt: null,
  bikesVisibility: 'nobody',
  avatarPath: null,
  profileVisibility: 'private',
  questProgressVisibility: 'kin',
  findableBy: 'link',
  findMeAskedAt: '2026-12-02T09:00:00Z',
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
    distanceKm: null,
    myRole: 'leader',
    meetingName: 'Ulbroka fuel',
    meetingPoint: [24.2853, 56.9365],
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
})

describe('the Ride tab', () => {
  it('offers Plan a ride, short or long, and keeps what is coming as Soon cards', async () => {
    renderAt('/ride')
    await titled('Ride')
    expect(screen.getByRole('button', { name: 'Plan a ride' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Short (daily)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Long' })).toHaveAttribute('aria-pressed', 'false')
    for (const name of ['Ride-outs near you', 'Record', 'Progress and challenges']) {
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
    expect(cards[0]).toHaveTextContent('Meeting point shown to riders who join')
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

  it('shows a guest Plan a ride, without their ride-outs', async () => {
    fake.user = null
    renderAt('/ride')
    await titled('Ride')
    expect(screen.getByRole('button', { name: 'Plan a ride' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Your ride-outs' })).toBeNull()
    expect(rideApi.myRideOuts).not.toHaveBeenCalled()
  })
})
