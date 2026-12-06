import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import { GUEST_STORAGE_KEY, isGuest } from '../features/auth/guest'
import i18n from '../i18n'
import type { DeleteAccountResult } from '../lib/api/account'
import type { AuthUser } from '../lib/api/auth'

// Signed in (or not) as the test decides; the deletion call and the profile API are faked.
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
const accountApi = vi.hoisted(() => ({ deleteMyAccount: vi.fn() }))
vi.mock('../lib/api/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/account')>()),
  ...accountApi,
}))
vi.mock('../lib/api/profile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/profile')>()),
  getMyProfile: vi.fn(() => new Promise(() => {})),
}))

const RIDER: AuthUser = { id: 'u1', email: 'rider@road.lv' }

function renderAt(...entries: string[]) {
  const router = createMemoryRouter(routes, { initialEntries: entries })
  render(<RouterProvider router={router} />)
  return router
}

const titled = (name: string) => screen.findByRole('heading', { level: 1, name })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const toast = () => document.querySelector('.toast-region')
const typeWord = (value: string) =>
  fireEvent.change(screen.getByRole('textbox'), { target: { value } })

/** Opens Delete account from Account and profile, so Back and Keep my account return there. */
async function openScreen() {
  const router = renderAt('/settings/account', '/settings/delete-account')
  await titled('Delete account')
  return router
}

/** What the real call does on success or a refused session: this device is signed out. */
function deletesAndSignsOut(result: DeleteAccountResult) {
  return async () => {
    await act(async () => fake.listener?.(null))
    return result
  }
}

beforeEach(() => {
  fake.user = RIDER
  accountApi.deleteMyAccount.mockReset().mockImplementation(deletesAndSignsOut({ ok: true }))
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Delete account', () => {
  it('Account and profile leads to it, and it says what goes', async () => {
    const router = renderAt('/settings/account')
    fireEvent.click(await screen.findByRole('link', { name: 'Delete account' }))
    await titled('Delete account')
    expect(router.state.location.pathname).toBe('/settings/delete-account')
    expect(
      screen.getByText('This deletes your RoadKin account and everything in it:'),
    ).toBeVisible()
    expect(screen.getByText('your profile photo')).toBeVisible()
    expect(screen.getByText(/This can't be undone/)).toBeVisible()
    expect(button('Delete my account')).toBeDisabled()
  })

  it('the button works only once DELETE is typed (any capitals)', async () => {
    await openScreen()
    const field = screen.getByLabelText('Type DELETE to confirm')
    expect(field).toHaveAccessibleDescription("Capitals don't matter.")
    for (const wrong of ['DELET', 'delete it', 'yes']) {
      typeWord(wrong)
      expect(button('Delete my account')).toBeDisabled()
    }
    typeWord('delete')
    expect(button('Delete my account')).toBeEnabled()
    // Enter with a wrong word does nothing.
    typeWord('nope')
    fireEvent.submit(field.closest('form')!)
    expect(accountApi.deleteMyAccount).not.toHaveBeenCalled()
  })

  it('deletes, signs out on this device and lands on Sign in', async () => {
    localStorage.setItem(GUEST_STORAGE_KEY, '1')
    const router = await openScreen()
    typeWord('DELETE')
    await act(async () => fireEvent.click(button('Delete my account')))

    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'))
    expect(accountApi.deleteMyAccount).toHaveBeenCalledTimes(1)
    expect(toast()).toHaveTextContent('Your account has been deleted.')
    expect(isGuest()).toBe(false)
    // Back doesn't return to the deleted account's screen.
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('one tap, one deletion: busy while it runs', async () => {
    let finish: (result: DeleteAccountResult) => void = () => {}
    accountApi.deleteMyAccount.mockImplementation(
      () => new Promise<DeleteAccountResult>((resolve) => (finish = resolve)),
    )
    await openScreen()
    typeWord('DELETE')
    fireEvent.click(button('Delete my account'))

    const busy = button('Deleting…')
    expect(busy).toBeDisabled()
    expect(busy).toHaveAttribute('aria-busy', 'true')
    expect(button('Keep my account')).toBeDisabled()
    expect(screen.getByRole('textbox')).toBeDisabled()
    fireEvent.submit(busy.closest('form')!)
    expect(accountApi.deleteMyAccount).toHaveBeenCalledTimes(1)

    await act(async () => finish({ ok: false, error: 'unknown' }))
  })

  it('a failure keeps the rider here, signed in, to try again', async () => {
    accountApi.deleteMyAccount.mockResolvedValue({ ok: false, error: 'network' })
    const router = await openScreen()
    typeWord('DELETE')
    await act(async () => fireEvent.click(button('Delete my account')))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No connection. Your account is still here. Check your internet and try again.',
    )
    expect(router.state.location.pathname).toBe('/settings/delete-account')
    expect(button('Delete my account')).toBeEnabled()

    accountApi.deleteMyAccount.mockResolvedValue({ ok: false, error: 'unknown' })
    await act(async () => fireEvent.click(button('Delete my account')))
    expect(screen.getByRole('alert')).toHaveTextContent("Your account wasn't deleted. Try again.")
  })

  it('a session the server no longer accepts: signed out, told so, on Sign in', async () => {
    accountApi.deleteMyAccount.mockImplementation(
      deletesAndSignsOut({ ok: false, error: 'sessionEnded' }),
    )
    const router = await openScreen()
    typeWord('DELETE')
    await act(async () => fireEvent.click(button('Delete my account')))

    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'))
    expect(toast()).toHaveTextContent(
      'Signed out. If your account still exists, sign in and try again.',
    )
  })

  it('offline: the button waits for a connection', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await openScreen()
    typeWord('DELETE')
    expect(button('Delete my account')).toBeDisabled()
    expect(screen.getByText('Deleting needs a connection.')).toBeVisible()
  })

  it('Keep my account goes back to Account and profile', async () => {
    const router = await openScreen()
    await act(async () => fireEvent.click(button('Keep my account')))
    await titled('Account and profile')
    expect(router.state.location.pathname).toBe('/settings/account')
    expect(accountApi.deleteMyAccount).not.toHaveBeenCalled()
  })

  it('in Latvian the word is DZĒST, and "dzest" counts', async () => {
    await i18n.changeLanguage('lv')
    renderAt('/settings/account', '/settings/delete-account')
    await titled('Dzēst kontu')
    const field = screen.getByLabelText('Lai apstiprinātu, ieraksti DZĒST')
    typeWord('DELETE')
    expect(button('Dzēst manu kontu')).toBeDisabled()
    typeWord('dzest')
    expect(button('Dzēst manu kontu')).toBeEnabled()
    expect(field).toHaveAccessibleDescription('Lielie burti un garumzīmes nav svarīgi.')
  })

  it('not signed in: asks the rider to sign in', async () => {
    fake.user = null
    renderAt('/settings/delete-account')
    expect(await screen.findByText('Sign in to delete your account.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Delete my account' })).toBeNull()
  })

  it('the old address in the Garage still opens it', async () => {
    const router = renderAt('/garage/delete-account')
    await titled('Delete account')
    expect(router.state.location.pathname).toBe('/settings/delete-account')
  })

  it('guests see no Delete account in Account and profile', async () => {
    fake.user = null
    renderAt('/settings/account')
    await titled('Account and profile')
    expect(screen.queryByRole('link', { name: 'Delete account' })).toBeNull()
  })
})
