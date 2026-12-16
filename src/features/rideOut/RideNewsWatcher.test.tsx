import { act, render, screen } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/router'
import { LONG_TOAST_MS, TOAST_MS } from '../../components/toast/ToastProvider'
import type { AuthUser } from '../../lib/api/auth'
import type { RideOut } from '../../lib/api/rideOuts'
import { myRideStates, type RideState } from '../../lib/api/rideStates'
import { fireJoined, fireLost, fireRideChange } from '../../test/riderLiveFake'
import { REJOIN_WAIT_MS, RETURN_DELAY_MS, SIGNAL_DELAY_MS } from '../live/liveSchedule'
import { KNOWN_RIDES_STORAGE_KEY, restartKnownRidesForTests } from './knownRides'

// The whole app, signed in, on a ride's page; the database's answers are faked.
const fake = vi.hoisted(() => ({
  user: null as AuthUser | null,
  tell: (() => {}) as (user: AuthUser | null) => void,
}))
vi.mock('../../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/auth')>()),
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    fake.tell = listener
    listener(fake.user)
    return () => {}
  },
}))
vi.mock('../../lib/api/garage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/garage')>()),
  getMainBike: async () => ({ ok: true, value: null }),
  listMyBikes: async () => ({ ok: true, value: [] }),
}))
const rideApi = vi.hoisted(() => ({ rideOut: vi.fn(), rideOutMembers: vi.fn() }))
vi.mock('../../lib/api/rideOuts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/rideOuts')>()),
  ...rideApi,
}))

const RIDER: AuthUser = { id: 'u1', email: 'rider@road.lv', providers: ['email'] }
const TOMORROW = new Date(Date.now() + 86_400_000).toISOString()
const JOINED: RideState = {
  id: 'r1',
  standing: 'joined',
  destination: 'Sigulda',
  departsAt: TOMORROW,
  cancelled: false,
  planChangedAt: null,
  asking: [],
  joined: [],
  declined: [],
}
const REMOVED: RideState = { ...JOINED, standing: 'declined', destination: null, departsAt: null }
const PAGE: RideOut = {
  id: 'r1',
  leaderId: 'u2',
  leaderName: 'Elīna Kalna',
  leaderAvatarPath: null,
  leaderBike: null,
  leaderIsKin: false,
  kind: 'short',
  destination: 'Sigulda',
  departsAt: TOMORROW,
  returnsAt: null,
  pace: 'chill',
  maxRiders: 6,
  riderCount: 2,
  learnersWelcome: false,
  note: null,
  visibility: 'nearby',
  cancelled: false,
  planChangedAt: null,
  myPlanConfirmedAt: null,
  distanceKm: null,
  myRole: 'joined',
  startTown: 'Ulbroka',
  startTownNear: false,
  meetingName: 'Ulbroka fuel',
  meetingPoint: [24.2853, 56.9365],
}

const states = vi.mocked(myRideStates)
const browser = { visibility: 'visible' as DocumentVisibilityState, online: true }
const REMOVED_TOAST = "You're no longer on this ride-out: Sigulda"

/** Opens the app on the ride's page; `after` ms of it have passed. */
async function open() {
  const router = createMemoryRouter(routes, { initialEntries: ['/ride/r1'] })
  const view = render(<RouterProvider router={router} />)
  await pass(0)
  act(() => fireJoined())
  return view
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const toast = () => document.querySelector('.toast-region .toast')!
const showing = () => (toast().classList.contains('is-on') ? toast().textContent : null)
function lock() {
  browser.visibility = 'hidden'
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
}
function unlock() {
  browser.visibility = 'visible'
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false })
  browser.visibility = 'visible'
  browser.online = true
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => browser.visibility)
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => browser.online)
  fake.user = RIDER
  states.mockReset().mockResolvedValue([JOINED])
  rideApi.rideOut.mockReset().mockResolvedValue({ ok: true, value: PAGE })
  rideApi.rideOutMembers.mockReset().mockResolvedValue({ ok: true, value: [] })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  states.mockReset().mockResolvedValue([])
})

const heading = (name: string) => screen.queryByRole('heading', { level: 1, name })
function removeRider() {
  states.mockResolvedValue([REMOVED])
  rideApi.rideOut.mockResolvedValue({ ok: true, value: null })
}

describe('a change while the app is open', () => {
  it('a removal: the toast for 6 seconds, and the page as for a ride that can’t be opened', async () => {
    await open()
    expect(heading('Sigulda')).toBeVisible()
    expect(screen.getAllByText('Ulbroka fuel').length).toBeGreaterThan(0)
    expect(showing()).toBeNull()

    removeRider()
    act(() => fireRideChange('u1'))
    await pass(SIGNAL_DELAY_MS)
    expect(showing()).toBe(REMOVED_TOAST)
    expect(heading("This ride-out can't be opened")).toBeVisible()
    expect(screen.queryByText('Ulbroka fuel')).toBeNull()

    await pass(LONG_TOAST_MS - 1)
    expect(showing()).toBe(REMOVED_TOAST)
    await pass(1)
    expect(showing()).toBeNull()
  })

  it('a new plan: an ordinary toast, and the page shows it', async () => {
    await open()
    const changed = { planChangedAt: new Date().toISOString() }
    states.mockResolvedValue([{ ...JOINED, ...changed }])
    rideApi.rideOut.mockResolvedValue({ ok: true, value: { ...PAGE, ...changed } })
    act(() => fireRideChange('u1'))
    await pass(SIGNAL_DELAY_MS)
    expect(showing()).toBe('Plan changed: Sigulda')
    expect(screen.getByRole('button', { name: 'Got it' })).toBeVisible()
    await pass(TOAST_MS)
    expect(showing()).toBeNull()
  })

  it('a failed read keeps the page as it was, says nothing, and the next one tells', async () => {
    await open()
    states.mockResolvedValueOnce(null)
    rideApi.rideOut.mockResolvedValueOnce({ ok: false, error: 'network' })
    act(() => fireRideChange('u1'))
    await pass(SIGNAL_DELAY_MS)
    expect(heading('Sigulda')).toBeVisible()
    expect(showing()).toBeNull()

    removeRider()
    act(() => fireRideChange('u1'))
    await pass(SIGNAL_DELAY_MS)
    expect(showing()).toBe(REMOVED_TOAST)
  })
})

describe('a change while the phone was locked or offline', () => {
  it('front, network and channel back together: each read once, one toast', async () => {
    await open()
    lock()
    browser.online = false
    act(() => fireLost())
    removeRider()
    await pass(3_600_000)
    expect(states).toHaveBeenCalledTimes(1)
    expect(showing()).toBeNull()

    unlock()
    browser.online = true
    act(() => void window.dispatchEvent(new Event('online')))
    await pass(500)
    act(() => fireJoined())
    await pass(SIGNAL_DELAY_MS)
    expect(showing()).toBe(REMOVED_TOAST)
    await pass(LONG_TOAST_MS)
    expect(showing()).toBeNull()

    await pass(60_000)
    expect(states).toHaveBeenCalledTimes(2)
    expect(rideApi.rideOut).toHaveBeenCalledTimes(2)
    expect(showing()).toBeNull()
  })

  it('a channel that comes back late means a second read, but no second toast', async () => {
    await open()
    lock()
    act(() => fireLost())
    removeRider()
    unlock()
    await pass(REJOIN_WAIT_MS)
    expect(showing()).toBe(REMOVED_TOAST)
    await pass(LONG_TOAST_MS)
    act(() => fireJoined())
    await pass(SIGNAL_DELAY_MS)
    expect(states).toHaveBeenCalledTimes(3)
    expect(showing()).toBeNull()
  })

  it('a computer unlocked without the page being told: the window in use again is enough', async () => {
    await open()
    act(() => fireLost())
    removeRider()
    await pass(120_000)
    expect(showing()).toBeNull()

    act(() => void window.dispatchEvent(new Event('focus')))
    await pass(REJOIN_WAIT_MS)
    expect(showing()).toBe(REMOVED_TOAST)
    expect(heading("This ride-out can't be opened")).toBeVisible()
  })

  it('a computer locked with the page still visible: the toast is there when it is unlocked', async () => {
    await open()
    const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    removeRider()
    act(() => fireRideChange('u1'))
    await pass(600_000)
    expect(showing()).toBe(REMOVED_TOAST)

    focus.mockReturnValue(true)
    act(() => void window.dispatchEvent(new Event('focus')))
    await pass(LONG_TOAST_MS - 1)
    expect(showing()).toBe(REMOVED_TOAST)
    await pass(1)
    expect(showing()).toBeNull()
  })

  it('a phone locked again before the answer: the toast waits for the next time', async () => {
    await open()
    lock()
    removeRider()
    unlock()
    states.mockImplementationOnce(async () => {
      browser.visibility = 'hidden'
      return [REMOVED]
    })
    await pass(RETURN_DELAY_MS)
    expect(showing()).toBeNull()
    lock()
    unlock()
    await pass(RETURN_DELAY_MS)
    expect(showing()).toBe(REMOVED_TOAST)
  })

  it('the app was closed: the next start says it, once', async () => {
    const first = await open()
    first.unmount()
    restartKnownRidesForTests()
    removeRider()

    const second = await open()
    expect(showing()).toBe(REMOVED_TOAST)
    second.unmount()
    restartKnownRidesForTests()

    await open()
    expect(showing()).toBeNull()
  })
})

describe("the phone's copy of the rides", () => {
  it('has the rides to come and no names, and signing out removes it', async () => {
    states.mockResolvedValue([
      { ...JOINED, id: 'r2', standing: 'leader', destination: 'Cēsis', asking: ['u7'] },
      JOINED,
      { ...REMOVED, id: 'r3' },
    ])
    await open()
    const kept = JSON.parse(localStorage.getItem(KNOWN_RIDES_STORAGE_KEY)!)
    expect(kept.rider).toBe('u1')
    expect(kept.rides.map((ride: { id: string }) => ride.id)).toEqual(['r2', 'r1'])
    expect(Object.keys(kept.rides[0]).sort()).toEqual([
      'asking',
      'cancelled',
      'departsAt',
      'destination',
      'id',
      'joined',
      'planChangedAt',
      'standing',
    ])

    await act(async () => fake.tell(null))
    expect(localStorage.getItem(KNOWN_RIDES_STORAGE_KEY)).toBeNull()
  })

  it("another account on the phone doesn't hear of them", async () => {
    const first = await open()
    first.unmount()
    restartKnownRidesForTests()
    fake.user = { ...RIDER, id: 'u9' }
    states.mockResolvedValue([])
    await open()
    expect(showing()).toBeNull()
  })

  it('a first start on this phone says nothing', async () => {
    states.mockResolvedValue([{ ...JOINED, planChangedAt: new Date().toISOString() }])
    await open()
    expect(showing()).toBeNull()
  })

  it('a broken copy is as good as none', async () => {
    localStorage.setItem(
      KNOWN_RIDES_STORAGE_KEY,
      JSON.stringify({ rider: 'u1', rides: [{ id: 'r1', standing: 'joined' }] }),
    )
    removeRider()
    await open()
    expect(showing()).toBeNull()
  })
})
