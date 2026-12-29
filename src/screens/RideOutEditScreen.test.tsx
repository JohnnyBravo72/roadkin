import { act, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import type { AuthUser } from '../lib/api/auth'
import type { Bike } from '../lib/api/garage'
import type { MyProfile } from '../lib/api/profile'
import type { RideOut } from '../lib/api/rideOuts'

// Signed in as the leader; profile, Garage and ride-outs are faked.
vi.mock('../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/auth')>()),
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    listener(RIDER)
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
  rideOut: vi.fn(),
  rideOutMembers: vi.fn(),
  rideLeaderBikeId: vi.fn(),
  editRideOut: vi.fn(),
  moveMeetingPoint: vi.fn(),
}))
vi.mock('../lib/api/rideOuts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/rideOuts')>()),
  ...rideApi,
}))
// The map picker answers at once with the point the test sets (MapLibre needs a real browser).
const picked = vi.hoisted(() => ({ point: [24.33, 57.08] as [number, number] }))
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
  bikesVisibility: 'everyone',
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
const bike = (id: string, manufacturer: string, model: string, isMain: boolean): Bike => ({
  id,
  manufacturer,
  model,
  type: 'adventure',
  cc: 700,
  isMain,
  createdAt: '2026-12-08T10:00:00Z',
  photos: [],
  odometerKm: null,
})
const HONDA = bike('b1', 'Honda', 'Africa Twin', true)
const YAMAHA = bike('b2', 'Yamaha', 'Ténéré 700', false)

const at = (hoursFromNow: number) => new Date(Date.now() + hoursFromNow * 3_600_000).toISOString()

function ride(extra: Partial<RideOut> = {}): RideOut {
  return {
    id: 'r1',
    leaderId: 'u1',
    leaderName: 'Mārtiņš',
    leaderAvatarPath: null,
    leaderBike: 'Yamaha Ténéré 700',
    leaderIsKin: false,
    kind: 'short',
    destination: 'Sigulda',
    departsAt: at(30),
    returnsAt: null,
    pace: 'steady',
    maxRiders: 6,
    riderCount: 4,
    learnersWelcome: false,
    note: 'Coffee stop',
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
  const router = createMemoryRouter(routes, { initialEntries: ['/ride/r1', path], initialIndex: 1 })
  render(<RouterProvider router={router} />)
  return router
}

beforeEach(() => {
  profileApi.getMyProfile.mockReset().mockResolvedValue({ ok: true, value: PROFILE })
  garageApi.getMainBike.mockReset().mockResolvedValue({ ok: true, value: HONDA })
  garageApi.listMyBikes.mockReset().mockResolvedValue({ ok: true, value: [HONDA, YAMAHA] })
  rideApi.rideOut.mockReset().mockResolvedValue({ ok: true, value: ride() })
  rideApi.rideOutMembers.mockReset().mockResolvedValue({ ok: true, value: [] })
  rideApi.rideLeaderBikeId.mockReset().mockResolvedValue({ ok: true, value: 'b2' })
  rideApi.editRideOut.mockReset()
  rideApi.moveMeetingPoint.mockReset()
})

describe('Edit ride-out', () => {
  it('starts from the ride as it is, with the bike picked for it, and saves it', async () => {
    rideApi.editRideOut.mockResolvedValue({ ok: true, value: 'r1' })
    const router = renderAt('/ride/r1/edit')
    expect(await screen.findByRole('heading', { level: 1, name: 'Edit ride-out' })).toBeVisible()
    expect(await screen.findByDisplayValue('Sigulda')).toBeVisible()
    expect(screen.getByDisplayValue('Ulbroka fuel')).toBeVisible()
    expect(screen.getByDisplayValue('Coffee stop')).toBeVisible()
    expect(await screen.findByText('Yamaha Ténéré 700', { selector: 'b' })).toBeVisible()
    expect(screen.getByText(/riders who joined see “Plan changed”/)).toBeVisible()

    fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'Cēsis' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' })))
    expect(rideApi.editRideOut).toHaveBeenCalledWith(
      'r1',
      expect.objectContaining({
        destination: 'Cēsis',
        meetingName: 'Ulbroka fuel',
        meetingPoint: [24.2853, 56.9365],
        startTown: 'Ulbroka',
        bikeId: 'b2',
        maxRiders: 6,
      }),
      { meetingName: 'Ulbroka fuel', meetingPoint: [24.2853, 56.9365], startTown: 'Ulbroka' },
    )
    expect(await screen.findByText('Ride-out saved')).toBeVisible()
    // Back to the ride's page.
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/ride/r1'))
  })

  it('shows the town riders see before they join, and the leader can pick another nearby', async () => {
    rideApi.editRideOut.mockResolvedValue({ ok: true, value: 'r1' })
    renderAt('/ride/r1/edit')
    const town = await screen.findByLabelText('Town riders see before they join')
    expect(town).toHaveDisplayValue('Starts in Ulbroka')
    const preview = () => document.querySelector('.ride-card--preview')
    expect(preview()).toHaveTextContent('Starts in Ulbroka')
    // Only towns from the list, at most five.
    const choices = [...(town as HTMLSelectElement).options].map((option) => option.text)
    expect(choices).toHaveLength(5)
    expect(choices).toContain('Starts near Rīga')

    fireEvent.change(town, { target: { value: 'Rīga' } })
    expect(preview()).toHaveTextContent('Starts near Rīga')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' })))
    expect(rideApi.editRideOut).toHaveBeenCalledWith(
      'r1',
      expect.objectContaining({ meetingPoint: [24.2853, 56.9365], startTown: 'Rīga' }),
      expect.anything(),
    )
  })

  it('works the town out again when the pin moves', async () => {
    rideApi.rideOut.mockResolvedValue({
      ok: true,
      value: ride({ startTown: 'Rīga', startTownNear: true }),
    })
    renderAt('/ride/r1/edit')
    const town = await screen.findByLabelText('Town riders see before they join')
    expect(town).toHaveDisplayValue('Starts near Rīga')
    fireEvent.click(screen.getByRole('button', { name: 'Change the meeting point on the map' }))
    expect(town).toHaveDisplayValue('Starts in Ādaži')
  })

  it("can't make the group smaller than the riders already in, with the leader", async () => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: ride({ maxRiders: 5, riderCount: 4 }) })
    renderAt('/ride/r1/edit')
    const fewer = await screen.findByRole('button', { name: 'Fewer riders' })
    fireEvent.click(fewer)
    expect(fewer).toBeDisabled()
    expect(screen.getByRole('group', { name: /^Group size/ })).toHaveTextContent('4')
  })

  it("says what the database refused, and keeps the rider's changes", async () => {
    rideApi.editRideOut.mockResolvedValue({ ok: false, error: 'closed' })
    renderAt('/ride/r1/edit')
    fireEvent.change(await screen.findByLabelText('Destination'), { target: { value: 'Cēsis' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save changes' })))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This ride-out has left or was cancelled',
    )
    expect(screen.getByDisplayValue('Cēsis')).toBeVisible()
  })

  it("isn't offered once the ride has left", async () => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: ride({ departsAt: at(-1) }) })
    renderAt('/ride/r1/edit')
    expect(await screen.findByText(/can't be edited any more/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull()
  })

  it("isn't offered for someone else's ride", async () => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: ride({ myRole: 'joined' }) })
    renderAt('/ride/r1/edit')
    expect(await screen.findByText(/can't be edited any more/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull()
  })
})

describe('Move meeting point', () => {
  it('moves the pin, and says riders will see "Plan changed"', async () => {
    rideApi.moveMeetingPoint.mockResolvedValue({ ok: true, value: true })
    const router = renderAt('/ride/r1/meeting')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Move meeting point' }),
    ).toBeVisible()
    expect(screen.getByText(/Moving the pin shows riders who joined/)).toBeVisible()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Change the meeting point on the map' }),
    )
    expect(screen.getByText('New pin on the map')).toBeVisible()
    fireEvent.change(screen.getByLabelText('Name of the meeting point'), {
      target: { value: '  Ādaži   car park ' },
    })
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Save meeting point' })),
    )
    expect(rideApi.moveMeetingPoint).toHaveBeenCalledWith(
      'r1',
      'Ādaži car park',
      [24.33, 57.08],
      'Ādaži',
    )
    expect(await screen.findByText('Meeting point saved')).toBeVisible()
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/ride/r1'))
  })

  it('works after departure, for 12 hours', async () => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: ride({ departsAt: at(-3) }) })
    renderAt('/ride/r1/meeting')
    expect(await screen.findByRole('button', { name: 'Save meeting point' })).toBeVisible()
  })

  it('needs a name', async () => {
    renderAt('/ride/r1/meeting')
    fireEvent.change(await screen.findByLabelText('Name of the meeting point'), {
      target: { value: '   ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save meeting point' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Name the meeting point')
    expect(rideApi.moveMeetingPoint).not.toHaveBeenCalled()
  })

  it('is not offered more than 12 hours after departure', async () => {
    rideApi.rideOut.mockResolvedValue({ ok: true, value: ride({ departsAt: at(-13) }) })
    renderAt('/ride/r1/meeting')
    expect(await screen.findByText(/can't be moved any more/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Save meeting point' })).toBeNull()
  })
})
