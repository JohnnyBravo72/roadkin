import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import {
  PENDING_KIN_STORAGE_KEY,
  PENDING_RIDER_STORAGE_KEY,
  resetKinRedirects,
} from '../features/kin/pendingKin'
import type { AuthUser } from '../lib/api/auth'
import type { RiderCard } from '../lib/api/kinRequests'

const fake = vi.hoisted(() => ({
  user: null as AuthUser | null,
  listener: null as ((user: AuthUser | null) => void) | null,
}))
vi.mock('../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/auth')>()),
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    fake.listener = listener
    listener(fake.user)
    return () => {}
  },
}))
const api = vi.hoisted(() => ({
  riderByLink: vi.fn(),
  riderProfile: vi.fn(),
  sendKinRequest: vi.fn(),
  myKinRequests: vi.fn(),
  myRiderLink: vi.fn(),
}))
vi.mock('../lib/api/kinRequests', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/kinRequests')>()),
  ...api,
}))
vi.mock('../lib/api/kin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/kin')>()),
  listMyKin: vi.fn(async () => ({ ok: true, value: [] })),
  openKinInvite: vi.fn(() => new Promise(() => {})),
}))
vi.mock('../lib/api/profile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/profile')>()),
  getMyProfile: vi.fn(() => new Promise(() => {})),
  avatarUrl: vi.fn(async () => null),
}))

const RIDER: AuthUser = { id: 'u1', email: 'rider@road.lv' }
const TOKEN = 'K7QM4XPAH4RV9NQT'
const OTHER = 'ZZZZ4XPAH4RV9NQT'
const ok = <T,>(value: T) => ({ ok: true, value })
const bruno: RiderCard = {
  id: 'b1',
  handle: 'bruno.k',
  displayName: 'Bruno',
  avatarPath: null,
  bikeModel: 'MT-07',
  relationship: 'none',
  canRequest: true,
}

function openApp(entry = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [entry] })
  render(<RouterProvider router={router} />)
  return router
}
const waiting = () => sessionStorage.getItem(PENDING_RIDER_STORAGE_KEY)
const heading = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name })

beforeEach(() => {
  fake.user = RIDER
  resetKinRedirects()
  sessionStorage.clear()
  api.riderByLink.mockReset().mockResolvedValue(ok(bruno))
  api.riderProfile.mockReset().mockResolvedValue(ok(bruno))
  api.sendKinRequest.mockReset().mockResolvedValue(ok({ result: 'requested' }))
  api.myKinRequests.mockReset().mockResolvedValue(ok({ incoming: [], outgoing: [] }))
  api.myRiderLink.mockReset().mockResolvedValue(ok(TOKEN))
})

describe("an opened rider's link", () => {
  it('opens the rider, where Add friend sends a request; nothing is sent by opening it', async () => {
    sessionStorage.setItem(PENDING_RIDER_STORAGE_KEY, TOKEN)
    const router = openApp()
    await heading('Bruno')
    expect(api.riderByLink).toHaveBeenCalledWith(TOKEN)
    expect(api.riderProfile).toHaveBeenCalledWith('b1', TOKEN)
    expect(api.sendKinRequest).not.toHaveBeenCalled()
    const { pathname, search, hash } = router.state.location
    expect(pathname + search + hash).toBe('/friends/b1')
    expect(waiting()).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Add friend' }))
    await waitFor(() => expect(api.sendKinRequest).toHaveBeenCalledWith('b1', TOKEN))

    // Answered: going Home stays Home.
    await act(() => router.navigate('/'))
    // Signed-in Home greets the rider (M4).
    await heading(/^Hi\b/)
  })

  it('answers a link that leads nowhere with one plain line', async () => {
    sessionStorage.setItem(PENDING_RIDER_STORAGE_KEY, TOKEN)
    api.riderByLink.mockResolvedValue(ok(null))
    openApp()
    await heading("This rider isn't available.")
    expect(waiting()).toBeNull()
  })

  it('tries again after a lost connection', async () => {
    sessionStorage.setItem(PENDING_RIDER_STORAGE_KEY, TOKEN)
    api.riderByLink.mockResolvedValueOnce({ ok: false, error: 'network' })
    openApp()
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await heading('Bruno')
  })

  it("takes the rider's own link to My QR", async () => {
    sessionStorage.setItem(PENDING_RIDER_STORAGE_KEY, TOKEN)
    api.riderByLink.mockResolvedValue(ok({ ...bruno, relationship: 'self' }))
    const router = openApp()
    await heading('My QR')
    expect(router.state.location.pathname).toBe('/friends/qr')
  })

  it('waits while a guest signs in, and the rest of the app stays usable', async () => {
    fake.user = null
    sessionStorage.setItem(PENDING_RIDER_STORAGE_KEY, TOKEN)
    const router = openApp()
    expect(
      await screen.findByText(
        'Sign in to see the rider whose link you opened. It waits here until you do.',
      ),
    ).toBeVisible()
    expect(api.riderByLink).not.toHaveBeenCalled()
    await act(() => router.navigate('/quest'))
    await heading('Quest')
    expect(waiting()).toBe(TOKEN)

    act(() => fake.listener?.(RIDER))
    await heading('Bruno')
    expect(waiting()).toBeNull()
  })

  it('works in the app that is already open, and leaves the address at once', async () => {
    const router = openApp('/quest')
    await heading('Quest')
    await act(() => router.navigate(`/#rider=${TOKEN}`))
    await heading('Bruno')
    expect(router.state.location.hash).toBe('')

    // A second link, opened where the first one was answered.
    api.riderByLink.mockResolvedValue(ok(null))
    await act(() => router.navigate(`/friends/b1#rider=${OTHER}`))
    await heading("This rider isn't available.")
    expect(api.riderByLink).toHaveBeenLastCalledWith(OTHER)
    expect(router.state.location.hash).toBe('')

    // And a third, where the second one was.
    api.riderByLink.mockResolvedValue(ok(bruno))
    await act(() => router.navigate(`/friends/link#rider=${TOKEN}`))
    await heading('Bruno')
  })

  it('replaces an invite that was still waiting: the newer link wins', async () => {
    sessionStorage.setItem(PENDING_KIN_STORAGE_KEY, 'K7QM4XPA')
    const router = openApp('/quest')
    await heading('Friends')
    await act(() => router.navigate(`/#rider=${TOKEN}`))
    await heading('Bruno')
    expect(sessionStorage.getItem(PENDING_KIN_STORAGE_KEY)).toBeNull()
  })

  it('leads to Friends when there is no link to open', async () => {
    const router = openApp('/friends/link')
    await heading('Friends')
    await waitFor(() => expect(router.state.location.pathname).toBe('/friends'))
  })
})
