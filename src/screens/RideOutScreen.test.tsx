import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import type { AuthUser } from '../lib/api/auth'
import type { Bike } from '../lib/api/garage'
import type { RideMember, RideOut } from '../lib/api/rideOuts'

// Signed in (or not) as the test decides; the Garage, ride-outs and Friends are faked.
const fake = vi.hoisted(() => ({ user: null as AuthUser | null }))
vi.mock('../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/auth')>()),
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    listener(fake.user)
    return () => {}
  },
}))
const garageApi = vi.hoisted(() => ({ getMainBike: vi.fn(), listMyBikes: vi.fn() }))
vi.mock('../lib/api/garage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/garage')>()),
  ...garageApi,
}))
const rideApi = vi.hoisted(() => ({
  rideOut: vi.fn(),
  rideOutMembers: vi.fn(),
  publicRideOut: vi.fn(),
  requestToJoin: vi.fn(),
  leaveRideOut: vi.fn(),
}))
vi.mock('../lib/api/rideOuts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/rideOuts')>()),
  ...rideApi,
}))
const kinApi = vi.hoisted(() => ({ sendKinRequest: vi.fn() }))
vi.mock('../lib/api/kinRequests', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/kinRequests')>()),
  ...kinApi,
}))

const RIDER: AuthUser = { id: 'u1', email: 'rider@road.lv', providers: ['email'] }
const bike = (id: string, model: string, isMain: boolean): Bike => ({
  id,
  manufacturer: id === 'b1' ? 'Honda' : 'Yamaha',
  model,
  type: 'adventure',
  cc: 700,
  isMain,
  createdAt: '2026-12-08T10:00:00Z',
  photos: [],
  odometerKm: null,
})
const HONDA = bike('b1', 'Africa Twin', true)
const YAMAHA = bike('b2', 'Ténéré 700', false)

const at = (hoursFromNow: number) => new Date(Date.now() + hoursFromNow * 3_600_000).toISOString()

function ride(extra: Partial<RideOut> = {}): RideOut {
  return {
    id: 'r1',
    leaderId: 'u2',
    leaderName: 'Elīna Kalna',
    leaderAvatarPath: null,
    leaderBike: null,
    leaderIsKin: false,
    kind: 'short',
    destination: 'Cēsis',
    departsAt: at(30),
    returnsAt: null,
    pace: 'chill',
    maxRiders: 6,
    riderCount: 3,
    learnersWelcome: true,
    note: 'Coffee in Līgatne.',
    visibility: 'everyone',
    cancelled: false,
    planChangedAt: null,
    distanceKm: null,
    myRole: null,
    meetingName: null,
    meetingPoint: null,
    ...extra,
  }
}

const KASPARS: RideMember = {
  riderId: 'u3',
  displayName: 'Kaspars',
  avatarPath: null,
  bike: 'BMW R 1250 GS',
  status: 'joined',
  isKin: true,
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content')

beforeEach(() => {
  fake.user = RIDER
  garageApi.getMainBike.mockReset().mockResolvedValue({ ok: true, value: HONDA })
  garageApi.listMyBikes.mockReset().mockResolvedValue({ ok: true, value: [HONDA, YAMAHA] })
  rideApi.rideOut.mockReset().mockResolvedValue({ ok: true, value: ride() })
  rideApi.rideOutMembers.mockReset().mockResolvedValue({ ok: true, value: [KASPARS] })
  rideApi.publicRideOut.mockReset()
  rideApi.requestToJoin.mockReset()
  rideApi.leaveRideOut.mockReset()
  kinApi.sendKinRequest.mockReset()
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard')
})

describe("a ride's page", () => {
  it('shows the ride without its meeting point, who rides, and is kept out of search engines', async () => {
    renderAt('/ride/r1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Cēsis' })).toBeVisible()
    expect(robots()).toBe('noindex')
    expect(document.title).toContain('Cēsis')
    expect(screen.getByText('Meeting point shown to riders who join')).toBeVisible()
    expect(screen.getByText('Coffee in Līgatne.')).toBeVisible()
    expect(rideApi.rideOut).toHaveBeenCalledWith('r1')

    const riders = screen.getByRole('heading', { level: 2, name: 'Riders' }).closest('section')!
    const rows = within(riders).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Elīna Kalna')
    expect(rows[0]).toHaveTextContent('Leads the ride')
    expect(
      within(rows[0]).getByRole('button', { name: 'Add Elīna Kalna as a friend' }),
    ).toBeVisible()
    expect(rows[1]).toHaveTextContent('Kaspars')
    expect(rows[1]).toHaveTextContent('BMW R 1250 GS')
    expect(rows[1]).toHaveTextContent('Friend')
    expect(within(rows[1]).queryByRole('button')).toBeNull()
    // Three riders: the leader, Kaspars, and one the reader may not see.
    expect(riders).toHaveTextContent('+1 more rider')
  })

  it('asks to join on the bike picked in "Which bike today?"', async () => {
    rideApi.requestToJoin.mockResolvedValue({ ok: true, value: 'requested' })
    renderAt('/ride/r1')
    const ask = await screen.findByRole('button', { name: 'Ask to join' })
    // It waits for the rider's bikes, which "Which bike today?" needs.
    await vi.waitFor(() => expect(ask).toBeEnabled())
    fireEvent.click(ask)
    const sheet = await screen.findByRole('dialog', { name: 'Which bike today?' })
    fireEvent.click(within(sheet).getByRole('button', { name: /Ténéré 700/ }))
    await vi.waitFor(() => expect(rideApi.requestToJoin).toHaveBeenCalledWith('r1', 'b2'))
    expect(await screen.findByText('Asked to join. Elīna Kalna decides.')).toBeVisible()
    await vi.waitFor(() => expect(rideApi.rideOut).toHaveBeenCalledTimes(2))
  })

  it("joins a friend's friends-only ride at once, without asking which bike when there is one", async () => {
    garageApi.listMyBikes.mockResolvedValue({ ok: true, value: [HONDA] })
    rideApi.rideOut.mockResolvedValue({
      ok: true,
      value: ride({ visibility: 'kin', leaderIsKin: true }),
    })
    rideApi.requestToJoin.mockResolvedValue({ ok: true, value: 'joined' })
    renderAt('/ride/r1')
    const join = await screen.findByRole('button', { name: 'Join ride' })
    await vi.waitFor(() => expect(join).toBeEnabled())
    await act(async () => fireEvent.click(join))
    expect(rideApi.requestToJoin).toHaveBeenCalledWith('r1', null)
    expect(await screen.findByText(/You're in\. The meeting point/)).toBeVisible()
    // Friends-only rides have no link to share.
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull()
  })

  it('withdraws a request with two taps', async () => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: ride({ myRole: 'requested' }) })
    rideApi.leaveRideOut.mockResolvedValue({ ok: true, value: true })
    renderAt('/ride/r1')
    expect(await screen.findByText('Asked to join. Waiting for Elīna Kalna.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw request' }))
    expect(rideApi.leaveRideOut).not.toHaveBeenCalled()
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Tap again to withdraw' })),
    )
    expect(rideApi.leaveRideOut).toHaveBeenCalledWith('r1')
    expect(await screen.findByText('Request withdrawn.')).toBeVisible()
  })

  it('shows a joined rider the meeting place and Leave', async () => {
    rideApi.rideOut.mockResolvedValue({
      ok: true,
      value: ride({ myRole: 'joined', meetingName: 'Ulbroka fuel', meetingPoint: [24.28, 56.93] }),
    })
    renderAt('/ride/r1')
    expect(await screen.findByText('Ulbroka fuel')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Leave this ride' })).toBeVisible()
  })

  it('says when a ride is full, with nothing to tap', async () => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: ride({ riderCount: 6 }) })
    renderAt('/ride/r1')
    expect(await screen.findByText('Full: every place is taken.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Ask to join' })).toBeNull()
  })

  it('tells a rider who was not taken that they cannot join, and nothing more', async () => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: ride({ myRole: 'declined' }) })
    renderAt('/ride/r1')
    expect(await screen.findByText("You can't join this ride-out.")).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Ask to join' })).toBeNull()
  })

  it('sends a friend request from the rider list', async () => {
    kinApi.sendKinRequest.mockResolvedValue({ ok: true, value: { result: 'requested' } })
    renderAt('/ride/r1')
    const add = await screen.findByRole('button', { name: 'Add Elīna Kalna as a friend' })
    await act(async () => fireEvent.click(add))
    expect(kinApi.sendKinRequest).toHaveBeenCalledWith('u2')
    expect(await screen.findByText('Request sent to Elīna Kalna.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Add Elīna Kalna as a friend' })).toBeNull()
  })

  it("copies an everyone ride's link to the app's root", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    renderAt('/ride/r1')
    const copy = await screen.findByRole('button', { name: 'Copy link' })
    await act(async () => fireEvent.click(copy))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/?ride=r1`)
    expect(await screen.findByText('Link copied.')).toBeVisible()
  })

  it("looks the same for any ride the rider can't see", async () => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: null })
    renderAt('/ride/r1')
    expect(
      await screen.findByRole('heading', { level: 1, name: "This ride-out can't be opened" }),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Ask to join' })).toBeNull()
    expect(robots()).toBe('noindex')
  })
})

describe('a ride link opened before signing in', () => {
  afterEach(() => sessionStorage.clear())

  it('brings the rider back to the ride once signed in, once', async () => {
    sessionStorage.setItem('roadkin.pendingRide', 'r1')
    const router = renderAt('/garage')
    expect(await screen.findByRole('heading', { level: 1, name: 'Cēsis' })).toBeVisible()
    expect(router.state.location.pathname).toBe('/ride/r1')
    expect(sessionStorage.getItem('roadkin.pendingRide')).toBeNull()
  })

  it('waits on Sign in', async () => {
    fake.user = null
    sessionStorage.setItem('roadkin.pendingRide', 'r1')
    const router = renderAt('/sign-in')
    await screen.findByRole('heading', { level: 1 })
    expect(router.state.location.pathname).toBe('/sign-in')
    expect(sessionStorage.getItem('roadkin.pendingRide')).toBe('r1')
  })
})

describe('the link preview for a visitor who is not signed in', () => {
  beforeEach(() => {
    fake.user = null
  })

  it('shows "A RoadKin rider" for a leader who is not findable by name, and Sign in', async () => {
    rideApi.publicRideOut.mockResolvedValue({
      ok: true,
      value: ride({ leaderId: '', leaderName: null }),
    })
    renderAt('/ride/r1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Cēsis' })).toBeVisible()
    expect(robots()).toBe('noindex')
    expect(screen.getByText('A RoadKin rider')).toBeVisible()
    expect(screen.getByText('Meeting point shown to riders who join')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Sign in or create account' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Riders' })).toBeNull()
    expect(rideApi.rideOut).not.toHaveBeenCalled()
    expect(rideApi.rideOutMembers).not.toHaveBeenCalled()
  })

  it("shows the leader's first name when they are findable by name", async () => {
    rideApi.publicRideOut.mockResolvedValue({
      ok: true,
      value: ride({ leaderId: '', leaderName: 'Elīna' }),
    })
    renderAt('/ride/r1')
    expect(await screen.findByText('Elīna')).toBeVisible()
  })

  it('looks the same for every ride without a preview', async () => {
    rideApi.publicRideOut.mockResolvedValue({ ok: true, value: null })
    renderAt('/ride/r1')
    expect(
      await screen.findByRole('heading', { level: 1, name: "This ride-out can't be opened" }),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'Sign in or create account' })).toBeVisible()
  })
})
