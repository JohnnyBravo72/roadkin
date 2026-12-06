import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import { PENDING_KIN_STORAGE_KEY, resetKinRedirects } from '../features/kin/pendingKin'
import type { AuthUser } from '../lib/api/auth'
import type { Kin, KinCodeAnswer } from '../lib/api/kin'

// Signed in (or not) as the test decides; the Kin API is faked.
const fake = vi.hoisted(() => ({ user: null as AuthUser | null }))
vi.mock('../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/auth')>()),
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    listener(fake.user)
    return () => {}
  },
}))
const kinApi = vi.hoisted(() => ({
  createKinInvite: vi.fn(),
  peekKinInvite: vi.fn(),
  acceptKinInvite: vi.fn(),
  listMyKin: vi.fn(),
  removeKin: vi.fn(),
}))
vi.mock('../lib/api/kin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/kin')>()),
  ...kinApi,
}))
vi.mock('../lib/api/profile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/profile')>()),
  getMyProfile: vi.fn(() => new Promise(() => {})),
  avatarUrl: vi.fn(async () => null),
}))

const RIDER: AuthUser = { id: 'u1', email: 'rider@road.lv' }
const ANDRIS = { id: 'a1', displayName: 'Andris', bikeModel: 'Africa Twin' }
const KIN: Kin = {
  id: 'k1',
  displayName: 'Elīna',
  avatarPath: null,
  bikeModel: 'Ténéré 700',
  kinSince: '2026-12-01T10:00:00Z',
}
const ok = <T,>(value: T) => ({ ok: true, value })
const answer = (result: KinCodeAnswer['result'], inviter = ANDRIS): KinCodeAnswer => ({
  result,
  inviter: result === 'ok' || result === 'alreadyKin' ? inviter : null,
})

function renderAt(...entries: string[]) {
  const router = createMemoryRouter(routes, { initialEntries: entries })
  render(<RouterProvider router={router} />)
  return router
}

const titled = (name: string) => screen.findByRole('heading', { level: 1, name })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const toast = () => document.querySelector('.toast-region')
const typeCode = (value: string) =>
  fireEvent.change(screen.getByLabelText('Invite code'), { target: { value } })

beforeEach(() => {
  fake.user = RIDER
  resetKinRedirects()
  sessionStorage.clear()
  kinApi.createKinInvite
    .mockReset()
    .mockResolvedValue(ok({ code: 'K7QM4XPA', expiresAt: '2026-12-11T18:00:00Z' }))
  kinApi.peekKinInvite.mockReset().mockResolvedValue(ok(answer('ok')))
  kinApi.acceptKinInvite.mockReset().mockResolvedValue(ok(answer('ok')))
  kinApi.listMyKin.mockReset().mockResolvedValue(ok([KIN]))
  kinApi.removeKin.mockReset().mockResolvedValue(ok(true))
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Home › Friends', () => {
  it('is linked from Home and lists my friends', async () => {
    const router = renderAt('/')
    fireEvent.click(await screen.findByRole('link', { name: 'Friends' }))
    await titled('Friends')
    expect(router.state.location.pathname).toBe('/friends')
    const list = screen.getByRole('list')
    expect(within(list).getByText('Elīna')).toBeVisible()
    expect(within(list).getByText('Ténéré 700')).toBeVisible()
    expect(within(list).getByText('Friends since 1 December')).toBeVisible()
  })

  it('the old address in the Garage still opens it', async () => {
    const router = renderAt('/garage/kin')
    await titled('Friends')
    expect(router.state.location.pathname).toBe('/friends')
  })

  it('says so when there are no friends yet', async () => {
    kinApi.listMyKin.mockResolvedValue(ok([]))
    renderAt('/friends')
    expect(await screen.findByText('No friends yet. Invite a rider you know.')).toBeVisible()
  })

  it('asks a guest to sign in, and says an opened invite waits', async () => {
    fake.user = null
    renderAt('/friends')
    expect(await screen.findByText('Sign in to add riders you know as friends.')).toBeVisible()
    expect(kinApi.listMyKin).not.toHaveBeenCalled()

    sessionStorage.setItem(PENDING_KIN_STORAGE_KEY, 'K7QM4XPB')
    renderAt('/friends')
    expect(
      await screen.findByText(
        'Sign in to answer the friend invite you opened. It waits here until you do.',
      ),
    ).toBeVisible()
    expect(kinApi.peekKinInvite).not.toHaveBeenCalled()
  })
})

describe('inviting', () => {
  it('shows the code once made, and copies the link to the root page with the code after #', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderAt('/friends')
    await titled('Friends')
    fireEvent.click(button('Create an invite'))

    expect(await screen.findByText('K7QM-4XPA')).toBeVisible()
    expect(screen.getByText('Works once, until 11 December.')).toBeVisible()
    expect(
      screen.getByText(
        'Anyone with this link or code can become your friend. Send it only to the rider you mean.',
      ),
    ).toBeVisible()

    fireEvent.click(button('Copy link'))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${location.origin}/#kin=K7QM4XPA`))
    await waitFor(() => expect(toast()).toHaveTextContent('Invite link copied.'))
  })
})

describe('answering an invite', () => {
  it('opens on its own from a link once signed in, shows who sent it, and adds them as a friend', async () => {
    sessionStorage.setItem(PENDING_KIN_STORAGE_KEY, 'K7QM4XPC')
    const router = renderAt('/')
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Andris invited you to be friends' }),
    ).toBeVisible()
    expect(router.state.location.pathname).toBe('/friends')
    expect(screen.getByText('Africa Twin')).toBeVisible()
    expect(kinApi.peekKinInvite).toHaveBeenCalledTimes(1)
    expect(kinApi.peekKinInvite).toHaveBeenCalledWith('K7QM4XPC')

    kinApi.listMyKin.mockResolvedValue(ok([KIN, { ...KIN, id: 'a1', displayName: 'Andris' }]))
    fireEvent.click(button('Add as friend'))
    await waitFor(() => expect(toast()).toHaveTextContent('You and Andris are now friends.'))
    expect(kinApi.acceptKinInvite).toHaveBeenCalledWith('K7QM4XPC')
    expect(screen.queryByText('Andris invited you to be friends')).toBeNull()
    expect(await within(screen.getByRole('list')).findByText('Andris')).toBeVisible()
    expect(sessionStorage.getItem(PENDING_KIN_STORAGE_KEY)).toBeNull()
  })

  it('Not now forgets the invite without accepting it', async () => {
    sessionStorage.setItem(PENDING_KIN_STORAGE_KEY, 'K7QM4XPD')
    renderAt('/friends')
    await screen.findByText('Andris invited you to be friends')
    fireEvent.click(button('Not now'))
    expect(screen.queryByText('Andris invited you to be friends')).toBeNull()
    expect(kinApi.acceptKinInvite).not.toHaveBeenCalled()
    expect(sessionStorage.getItem(PENDING_KIN_STORAGE_KEY)).toBeNull()
  })

  it('catches a code of the wrong shape without asking the database', async () => {
    renderAt('/friends')
    await titled('Friends')
    typeCode('K7QM-4XP0')
    fireEvent.click(button('Look it up'))
    expect(
      screen.getByText('An invite code has 8 letters and numbers, like K7QM-4XPA.'),
    ).toBeVisible()
    expect(kinApi.peekKinInvite).not.toHaveBeenCalled()
  })

  it('looks up a typed code, in any case and with a dash', async () => {
    renderAt('/friends')
    await titled('Friends')
    typeCode('k7qm-4xpe')
    fireEvent.click(button('Look it up'))
    expect(await screen.findByText('Andris invited you to be friends')).toBeVisible()
    expect(kinApi.peekKinInvite).toHaveBeenCalledWith('K7QM4XPE')
  })

  it.each([
    ['invalid', 'K7QM4XPF', /This invite doesn't work/],
    ['own', 'K7QM4XPG', "That's your own invite. Send it to the rider you want to add."],
    ['alreadyKin', 'K7QM4XPH', 'You and Andris are already friends.'],
    ['tooManyTries', 'K7QM4XPJ', "Too many codes that didn't work. Wait an hour, then try again."],
  ] as const)('explains a %s code', async (result, code, text) => {
    kinApi.peekKinInvite.mockResolvedValue(ok(answer(result)))
    renderAt('/friends')
    await titled('Friends')
    typeCode(code)
    fireEvent.click(button('Look it up'))
    expect(await screen.findByText(text)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Add as friend' })).toBeNull()
    fireEvent.click(button('OK'))
    expect(screen.queryByText(text)).toBeNull()
  })
})

describe('removing a friend', () => {
  it('needs a second tap, then removes them for both', async () => {
    renderAt('/friends')
    await screen.findByText('Elīna')
    fireEvent.click(button('Remove Elīna from your friends'))
    expect(kinApi.removeKin).not.toHaveBeenCalled()

    kinApi.listMyKin.mockResolvedValue(ok([]))
    fireEvent.click(button('Tap again to remove Elīna from your friends'))
    await waitFor(() => expect(toast()).toHaveTextContent('You and Elīna are no longer friends.'))
    expect(kinApi.removeKin).toHaveBeenCalledWith('k1')
    expect(await screen.findByText('No friends yet. Invite a rider you know.')).toBeVisible()
  })
})
