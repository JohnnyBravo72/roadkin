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
  confirmPlan: vi.fn(),
  answerRequest: vi.fn(),
  removeRider: vi.fn(),
  cancelRideOut: vi.fn(),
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
    myPlanConfirmedAt: null,
    distanceKm: null,
    myRole: null,
    startTown: 'Ulbroka',
    startTownNear: false,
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
  requestedAt: '2026-12-10T10:00:00Z',
  planConfirmedAt: '2026-12-10T10:00:00Z',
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
  rideApi.confirmPlan.mockReset()
  rideApi.answerRequest.mockReset()
  rideApi.removeRider.mockReset()
  rideApi.cancelRideOut.mockReset()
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
    expect(screen.getByText('Starts in Ulbroka')).toBeVisible()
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

  it('shows a joined rider the meeting place with Directions, and Leave', async () => {
    rideApi.rideOut.mockResolvedValue({
      ok: true,
      value: ride({ myRole: 'joined', meetingName: 'Ulbroka fuel', meetingPoint: [24.28, 56.93] }),
    })
    renderAt('/ride/r1')
    const meeting = (await screen.findByText('Meeting point', { selector: '.eyebrow' })).closest(
      'section',
    )!
    expect(meeting).toHaveTextContent('Ulbroka fuel')
    expect(meeting).toHaveTextContent('56.93000, 24.28000')
    // jsdom is neither a phone nor an iPad: Google Maps in the browser.
    const directions = within(meeting).getByRole('link', { name: 'Directions' })
    expect(directions).toHaveAttribute(
      'href',
      'https://www.google.com/maps/dir/?api=1&destination=56.930000,24.280000',
    )
    expect(directions).toHaveAttribute('target', '_blank')
    // Only the leader moves it.
    expect(within(meeting).queryByRole('link', { name: 'Move meeting point' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Leave this ride' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Plan changed' })).toBeNull()
  })

  it('shows a joined rider "Plan changed" until they tap Got it', async () => {
    const changed = ride({
      myRole: 'joined',
      meetingName: 'Ulbroka fuel',
      meetingPoint: [24.28, 56.93],
      planChangedAt: at(-1),
      myPlanConfirmedAt: null,
    })
    rideApi.rideOut
      .mockResolvedValueOnce({ ok: true, value: changed })
      .mockResolvedValue({ ok: true, value: { ...changed, myPlanConfirmedAt: at(0) } })
    rideApi.confirmPlan.mockResolvedValue({ ok: true, value: true })
    renderAt('/ride/r1')
    const card = (await screen.findByRole('heading', { level: 2, name: 'Plan changed' })).closest(
      'section',
    )!
    expect(card).toHaveTextContent('Elīna Kalna changed the time or the meeting point.')
    // The ride's card says it too.
    expect(screen.getAllByText('Plan changed')).toHaveLength(2)
    await act(async () => fireEvent.click(within(card).getByRole('button', { name: 'Got it' })))
    expect(rideApi.confirmPlan).toHaveBeenCalledWith('r1')
    await vi.waitFor(() => expect(screen.queryByText('Plan changed')).toBeNull())
    // Who else has seen it is the leader's to know.
    expect(screen.queryByText(/seen the latest change/)).toBeNull()
  })

  it('says when a ride is full, with nothing to tap', async () => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: ride({ riderCount: 6 }) })
    renderAt('/ride/r1')
    expect(await screen.findByText('Full: every place is taken.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Ask to join' })).toBeNull()
  })

  it('is one page for a rider who was declined, removed or blocked: it cannot be opened', async () => {
    // The database answers all three with no ride (pgTAP ride_outs_live.test.sql, D74).
    rideApi.rideOut.mockResolvedValue({ ok: true, value: null })
    rideApi.rideOutMembers.mockResolvedValue({
      ok: true,
      value: [{ ...KASPARS, riderId: 'u1', status: 'declined' }],
    })
    renderAt('/ride/r1')
    expect(
      await screen.findByRole('heading', { level: 1, name: "This ride-out can't be opened" }),
    ).toBeVisible()
    expect(screen.queryByText('Cēsis')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ask to join' })).toBeNull()
  })

  it('declined while the page was open and tapping Ask to join: the ride takes nobody more', async () => {
    rideApi.requestToJoin.mockResolvedValue({ ok: true, value: 'closed' })
    garageApi.listMyBikes.mockResolvedValue({ ok: true, value: [HONDA] })
    renderAt('/ride/r1')
    const ask = await screen.findByRole('button', { name: 'Ask to join' })
    await vi.waitFor(() => expect(ask).toBeEnabled())
    await act(async () => fireEvent.click(ask))
    expect(await screen.findByText("This ride-out can't be joined any more.")).toBeVisible()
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

describe("the leader's own ride", () => {
  const ANNA: RideMember = {
    riderId: 'u4',
    displayName: 'Anna',
    avatarPath: null,
    bike: null,
    status: 'requested',
    requestedAt: '2026-12-11T10:00:00Z',
    planConfirmedAt: null,
    isKin: false,
  }
  const mine = (extra: Partial<RideOut> = {}) =>
    ride({
      leaderId: RIDER.id,
      leaderName: 'Mārtiņš Ozols',
      myRole: 'leader',
      riderCount: 2,
      meetingName: 'Ulbroka fuel',
      meetingPoint: [24.28, 56.93],
      ...extra,
    })

  beforeEach(() => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: mine() })
    rideApi.rideOutMembers.mockResolvedValue({ ok: true, value: [KASPARS, ANNA] })
  })

  it('shows the requests, the meeting point with Move, Edit and Cancel; nothing to join', async () => {
    renderAt('/ride/r1')
    const requests = (
      await screen.findByRole('heading', { level: 2, name: '1 rider asking to join' })
    ).closest('section')!
    expect(within(requests).getByRole('listitem')).toHaveTextContent('Anna')
    expect(within(requests).getByRole('button', { name: 'Accept Anna on the ride' })).toBeEnabled()

    const meeting = screen.getByText('Meeting point', { selector: '.eyebrow' }).closest('section')!
    expect(within(meeting).getByRole('link', { name: 'Directions' })).toBeVisible()
    expect(within(meeting).getByRole('link', { name: 'Move meeting point' })).toHaveAttribute(
      'href',
      '/ride/r1/meeting',
    )
    expect(screen.getByText('You lead this ride-out')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Edit ride-out' })).toHaveAttribute(
      'href',
      '/ride/r1/edit',
    )
    expect(screen.queryByRole('button', { name: /Ask to join|Join ride/ })).toBeNull()

    // Anna asked; she isn't among the riders until she's accepted.
    const riders = screen.getByRole('heading', { level: 2, name: 'Riders' }).closest('section')!
    expect(riders).not.toHaveTextContent('Anna')
    expect(riders).toHaveTextContent('Kaspars')
    // No change yet, so no "seen" lines.
    expect(riders).not.toHaveTextContent(/seen/)
  })

  it('accepts and declines requests', async () => {
    rideApi.answerRequest.mockResolvedValueOnce({ ok: true, value: 'joined' })
    renderAt('/ride/r1')
    const accept = await screen.findByRole('button', { name: 'Accept Anna on the ride' })
    await act(async () => fireEvent.click(accept))
    expect(rideApi.answerRequest).toHaveBeenCalledWith('r1', 'u4', true)
    expect(await screen.findByText('Anna is in and sees the meeting point.')).toBeVisible()
    await vi.waitFor(() => expect(rideApi.rideOut).toHaveBeenCalledTimes(2))

    rideApi.answerRequest.mockResolvedValueOnce({ ok: true, value: 'declined' })
    const decline = await screen.findByRole('button', { name: 'Decline the request from Anna' })
    // It is final (D74), so the first tap only says what it does.
    fireEvent.click(decline)
    expect(screen.getByText("Anna can't ask to join this ride again.")).toBeVisible()
    expect(rideApi.answerRequest).toHaveBeenCalledTimes(1)
    fireEvent.blur(decline)
    expect(screen.queryByText("Anna can't ask to join this ride again.")).toBeNull()

    fireEvent.click(decline)
    const again = screen.getByRole('button', { name: 'Tap again to decline' })
    await act(async () => fireEvent.click(again))
    expect(rideApi.answerRequest).toHaveBeenLastCalledWith('r1', 'u4', false)
    expect(
      await screen.findByText("Declined. Anna can't ask to join this ride again."),
    ).toBeVisible()
  })

  it('waits with Accept while the ride is full, and says how to make room', async () => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: mine({ riderCount: 6 }) })
    renderAt('/ride/r1')
    expect(await screen.findByRole('button', { name: 'Accept Anna on the ride' })).toBeDisabled()
    expect(screen.getByText(/make the group bigger in Edit ride-out/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Decline the request from Anna' })).toBeEnabled()
  })

  it('cancels the ride with two taps', async () => {
    rideApi.cancelRideOut.mockResolvedValue({ ok: true, value: true })
    renderAt('/ride/r1')
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel ride-out' }))
    expect(rideApi.cancelRideOut).not.toHaveBeenCalled()
    expect(screen.getByText(/Cancelling is final/)).toBeVisible()
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Tap again to cancel' })),
    )
    expect(rideApi.cancelRideOut).toHaveBeenCalledWith('r1')
    expect(await screen.findByText('Ride-out cancelled.')).toBeVisible()
  })

  it('shows who has seen a change, and takes a rider off with two taps', async () => {
    const ILZE: RideMember = {
      ...KASPARS,
      riderId: 'u5',
      displayName: 'Ilze',
      planConfirmedAt: null,
    }
    rideApi.rideOut.mockResolvedValue({
      ok: true,
      value: mine({ riderCount: 3, planChangedAt: at(-1) }),
    })
    rideApi.rideOutMembers.mockResolvedValue({ ok: true, value: [KASPARS, ILZE] })
    rideApi.removeRider.mockResolvedValue({ ok: true, value: true })
    renderAt('/ride/r1')
    const riders = (await screen.findByRole('heading', { level: 2, name: 'Riders' })).closest(
      'section',
    )!
    expect(riders).toHaveTextContent('1 of 2 riders have seen the latest change.')
    const rows = within(riders).getAllByRole('listitem')
    expect(rows[1]).toHaveTextContent('Kaspars')
    expect(rows[1]).toHaveTextContent('Saw the change')
    expect(rows[2]).toHaveTextContent('Ilze')
    expect(rows[2]).toHaveTextContent("Hasn't seen the change yet")
    // The leader's own card never says "Plan changed": it's their change.
    expect(screen.queryByRole('heading', { name: 'Plan changed' })).toBeNull()

    fireEvent.click(within(rows[2]).getByRole('button', { name: 'Remove Ilze from the ride' }))
    expect(rideApi.removeRider).not.toHaveBeenCalled()
    expect(rows[2]).toHaveTextContent('Ilze loses the meeting point at once')
    await act(async () =>
      fireEvent.click(within(rows[2]).getByRole('button', { name: 'Tap again to remove' })),
    )
    expect(rideApi.removeRider).toHaveBeenCalledWith('r1', 'u5')
    expect(await screen.findByText('Ilze is no longer on the ride.')).toBeVisible()
  })

  it('after departure: no requests, Edit or Cancel, but Move for 12 hours', async () => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: mine({ departsAt: at(-2) }) })
    renderAt('/ride/r1')
    expect(await screen.findByText('This ride-out has left.')).toBeVisible()
    expect(screen.queryByRole('heading', { name: /asking to join/ })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Edit ride-out' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Cancel ride-out' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Move meeting point' })).toBeVisible()
  })

  it('more than 12 hours after departure, or cancelled: the meeting point stays put', async () => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: mine({ departsAt: at(-13) }) })
    renderAt('/ride/r1')
    expect(await screen.findByRole('link', { name: 'Directions' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Move meeting point' })).toBeNull()
  })

  it('a cancelled ride says so and offers nothing to change', async () => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: mine({ cancelled: true }) })
    renderAt('/ride/r1')
    expect(await screen.findByText('You cancelled this ride-out.')).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Move meeting point' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Edit ride-out' })).toBeNull()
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
    expect(screen.getByText('Starts in Ulbroka')).toBeVisible()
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
