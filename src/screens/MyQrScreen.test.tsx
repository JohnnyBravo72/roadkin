import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import type { AuthUser } from '../lib/api/auth'
import type { MyProfile } from '../lib/api/profile'

const fake = vi.hoisted(() => ({ user: null as AuthUser | null }))
vi.mock('../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/auth')>()),
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    listener(fake.user)
    return () => {}
  },
}))
const api = vi.hoisted(() => ({
  myRiderLink: vi.fn(),
  resetRiderLink: vi.fn(),
  myKinRequests: vi.fn(),
}))
vi.mock('../lib/api/kinRequests', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/kinRequests')>()),
  ...api,
}))
const profileApi = vi.hoisted(() => ({ getMyProfile: vi.fn(), avatarUrl: vi.fn() }))
vi.mock('../lib/api/profile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/profile')>()),
  ...profileApi,
}))

const OLD = 'K7QM4XPAH4RV9NQT'
const NEW = 'ZZZZ4XPAH4RV9NQT'
const ok = <T,>(value: T) => ({ ok: true, value })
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

function renderAt(entry: string) {
  const router = createMemoryRouter(routes, { initialEntries: [entry] })
  render(<RouterProvider router={router} />)
  return router
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const toast = () => document.querySelector('.toast-region')
const link = (token: string) => `${window.location.origin}/#rider=${token}`

/** Gives navigator these (jsdom has neither sharing nor a clipboard); removed after each test. */
function withNavigator(extra: Record<string, unknown>) {
  for (const [key, value] of Object.entries(extra)) {
    Object.defineProperty(navigator, key, { value, configurable: true })
  }
}

beforeEach(() => {
  fake.user = { id: 'u1', email: 'rider@road.lv' }
  api.myRiderLink.mockReset().mockResolvedValue(ok(OLD))
  api.resetRiderLink.mockReset().mockResolvedValue(ok(NEW))
  api.myKinRequests.mockReset().mockResolvedValue(ok({ incoming: [], outgoing: [] }))
  profileApi.getMyProfile.mockReset().mockResolvedValue(ok(PROFILE))
  profileApi.avatarUrl.mockReset().mockResolvedValue(null)
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard')
  Reflect.deleteProperty(navigator, 'share')
})

describe('Home › Friends › My QR', () => {
  it("shows the rider's QR and nickname, and copies their link", async () => {
    const writeText = vi.fn(async () => {})
    withNavigator({ clipboard: { writeText } })
    renderAt('/friends/qr')
    expect(await screen.findByRole('img', { name: 'Your QR code' })).toBeVisible()
    expect(screen.getByRole('heading', { level: 1, name: 'My QR' })).toBeVisible()
    expect(screen.getByText('@martins.o')).toBeVisible()
    // Nothing to share with on this device: only Copy.
    expect(screen.queryByRole('button', { name: 'Share my link' })).toBeNull()
    fireEvent.click(button('Copy link'))
    await waitFor(() => expect(toast()).toHaveTextContent('Your link is copied.'))
    expect(writeText).toHaveBeenCalledWith(link(OLD))
  })

  it("shares the link, and says so when it can't be copied", async () => {
    const share = vi.fn(async () => {})
    const writeText = vi.fn(async () => {
      throw new Error('no')
    })
    withNavigator({ clipboard: { writeText }, share })
    renderAt('/friends/qr')
    fireEvent.click(await screen.findByRole('button', { name: 'Share my link' }))
    expect(share).toHaveBeenCalledWith({ text: `Add me as a friend on RoadKin: ${link(OLD)}` })
    fireEvent.click(button('Copy link'))
    await waitFor(() => expect(toast()).toHaveTextContent("Couldn't copy the link."))
  })

  it('asks before a reset, then shows the new QR', async () => {
    renderAt('/friends/qr')
    const before = (await screen.findByRole('img', { name: 'Your QR code' })).innerHTML
    fireEvent.click(button('Reset my link'))
    const sheet = await screen.findByRole('dialog', { name: 'Reset your link?' })
    expect(sheet).toHaveTextContent('The old ones stop working for everyone.')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(document.querySelector('.sheet')).not.toHaveClass('is-open'))
    expect(api.resetRiderLink).not.toHaveBeenCalled()

    fireEvent.click(button('Reset my link'))
    await waitFor(() => expect(document.querySelector('.sheet')).toHaveClass('is-open'))
    fireEvent.click(button('Reset'))
    await waitFor(() => expect(toast()).toHaveTextContent('You have a new QR and link.'))
    expect(api.resetRiderLink).toHaveBeenCalledOnce()
    await waitFor(() => expect(document.querySelector('.qr-code')!.innerHTML).not.toBe(before))
  })

  it('keeps the old QR when the reset fails, and says why', async () => {
    api.resetRiderLink.mockResolvedValue({ ok: false, error: 'network' })
    renderAt('/friends/qr')
    const before = (await screen.findByRole('img', { name: 'Your QR code' })).innerHTML
    fireEvent.click(button('Reset my link'))
    await waitFor(() => expect(document.querySelector('.sheet')).toHaveClass('is-open'))
    fireEvent.click(button('Reset'))
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
    expect(document.querySelector('.qr-code')!.innerHTML).toBe(before)
  })

  it("shows no QR to a rider who chose Nobody: it wouldn't work", async () => {
    profileApi.getMyProfile.mockResolvedValue(ok({ ...PROFILE, findableBy: 'nobody' }))
    renderAt('/friends/qr')
    expect(await screen.findByText(/You chose Nobody/)).toBeVisible()
    expect(screen.getByRole('link', { name: 'Who can find me' })).toHaveAttribute(
      'href',
      '/settings/privacy/find',
    )
    expect(screen.queryByRole('img', { name: 'Your QR code' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull()
  })

  it("offers to try again when it didn't load", async () => {
    api.myRiderLink.mockResolvedValueOnce({ ok: false, error: 'network' })
    renderAt('/friends/qr')
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
    fireEvent.click(button('Try again'))
    expect(await screen.findByRole('img', { name: 'Your QR code' })).toBeVisible()
  })

  it('asks a guest to sign in', async () => {
    fake.user = null
    renderAt('/friends/qr')
    expect(await screen.findByText('Sign in to add riders you know as friends.')).toBeVisible()
    expect(api.myRiderLink).not.toHaveBeenCalled()
  })
})
