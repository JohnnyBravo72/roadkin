import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import { GUEST_STORAGE_KEY, isGuest, setGuest } from '../features/auth/guest'
import type { AuthUser } from '../lib/api/auth'

// The auth API, faked: tests decide every answer and when the rider is signed in.
const fake = vi.hoisted(() => ({
  user: null as AuthUser | null,
  listeners: new Set<(user: AuthUser | null) => void>(),
}))
const api = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  resendSignUpCode: vi.fn(),
  sendSignInCode: vi.fn(),
  verifyEmailCode: vi.fn(),
  sendPasswordResetCode: vi.fn(),
  resetPassword: vi.fn(),
  signInWithGoogle: vi.fn(),
  signOut: vi.fn(),
}))
vi.mock('../lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/auth')>()),
  ...api,
  onAuthChange: (listener: (user: AuthUser | null) => void) => {
    fake.listeners.add(listener)
    listener(fake.user)
    return () => fake.listeners.delete(listener)
  },
}))

const RIDER: AuthUser = { id: 'u1', email: 'rider@road.lv' }
const OK = { ok: true }

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

/** Supabase reports a session (or its end), as after a successful sign-in. */
function setSignedIn(user: AuthUser | null) {
  fake.user = user
  act(() => fake.listeners.forEach((listener) => listener(user)))
}

const h1 = () => screen.findByRole('heading', { level: 1 })
/** Waits for the screen (or step) with this title. */
const titled = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const toast = () => document.querySelector('.toast-region')

beforeEach(() => {
  fake.user = null
  fake.listeners.clear()
  for (const fn of Object.values(api)) fn.mockReset().mockResolvedValue(OK)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('where the app opens', () => {
  it('first launch (not signed in, not a guest yet) opens Sign in', async () => {
    setGuest(false)
    renderAt('/')
    await titled(/Find your road/)
  })

  it('a guest opens on Home', async () => {
    renderAt('/')
    await titled('Home')
  })

  it('a signed-in rider opens on Home, and Sign in sends them there too', async () => {
    setGuest(false)
    fake.user = RIDER
    renderAt('/sign-in')
    await titled('Home')
  })

  it('links to a screen open directly, even on first launch', async () => {
    setGuest(false)
    renderAt('/quest')
    await titled('Quest')
  })

  it('Continue as guest opens Home and is remembered', async () => {
    setGuest(false)
    renderAt('/')
    await h1()
    fireEvent.click(button('Continue as guest'))
    await titled('Home')
    expect(localStorage.getItem(GUEST_STORAGE_KEY)).toBe('1')
  })
})

describe('Sign in screen', () => {
  async function openSignIn() {
    renderAt('/sign-in')
    await h1()
  }

  it('checks the email and password before sending anything', async () => {
    await openSignIn()
    fireEvent.click(button('Sign in & ride'))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your email address.')
    type('Email', 'rider@road.lv')
    fireEvent.click(button('Sign in & ride'))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your password.')
    expect(api.signInWithPassword).not.toHaveBeenCalled()
  })

  it('says so when the password is wrong', async () => {
    api.signInWithPassword.mockResolvedValue({ ok: false, error: 'invalidCredentials' })
    await openSignIn()
    type('Email', ' rider@road.lv ')
    type('Password', 'wrong-one')
    fireEvent.click(button('Sign in & ride'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password.')
    expect(api.signInWithPassword).toHaveBeenCalledWith('rider@road.lv', 'wrong-one')
  })

  it('signs in with email and password and goes Home', async () => {
    await openSignIn()
    type('Email', 'rider@road.lv')
    type('Password', 'right-password')
    fireEvent.click(button('Sign in & ride'))
    await waitFor(() => expect(api.signInWithPassword).toHaveBeenCalled())
    setSignedIn(RIDER)
    await titled('Home')
  })

  it('an unconfirmed email gets a new code and the code step', async () => {
    api.signInWithPassword.mockResolvedValue({ ok: false, error: 'emailNotConfirmed' })
    await openSignIn()
    type('Email', 'rider@road.lv')
    type('Password', 'right-password')
    fireEvent.click(button('Sign in & ride'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Check your email' })).toBeVisible()
    expect(api.resendSignUpCode).toHaveBeenCalledWith('rider@road.lv')
    expect(screen.getByRole('alert')).toHaveTextContent('Confirm your email first')
  })

  it('creates an account and confirms it with the emailed code', async () => {
    await openSignIn()
    fireEvent.click(button('Create an account'))
    const title = await screen.findByRole('heading', { level: 1, name: 'Create your account' })
    // Keyboard and screen-reader users continue from the new step's heading.
    expect(title).toHaveFocus()

    type('Email', 'rider@road.lv')
    type('New password (at least 8 characters)', 'short')
    fireEvent.click(button('Create account'))
    expect(screen.getByRole('alert')).toHaveTextContent('Use at least 8 characters.')

    type('New password (at least 8 characters)', 'long-enough')
    fireEvent.click(button('Create account'))
    await screen.findByRole('heading', { level: 1, name: 'Check your email' })
    expect(api.signUp).toHaveBeenCalledWith('rider@road.lv', 'long-enough')
    expect(screen.getByText('We sent a code to rider@road.lv. Enter it here.')).toBeVisible()
    // A code was just sent: the next one waits a minute.
    expect(button(/New code in \d+ s/)).toBeDisabled()

    type('Code from the email', '12')
    fireEvent.click(button('Confirm'))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the numbers from the email.')

    api.verifyEmailCode.mockResolvedValueOnce({ ok: false, error: 'invalidCode' })
    type('Code from the email', '12 34 56')
    fireEvent.click(button('Confirm'))
    expect(await screen.findByRole('alert')).toHaveTextContent('That code is wrong or has expired')
    expect(api.verifyEmailCode).toHaveBeenCalledWith('rider@road.lv', '123456')

    fireEvent.click(button('Confirm'))
    await waitFor(() => expect(api.verifyEmailCode).toHaveBeenCalledTimes(2))
    setSignedIn(RIDER)
    await titled('Home')
  })

  it('signs in with an emailed code instead of a password', async () => {
    await openSignIn()
    fireEvent.click(button('Email me a sign-in code instead'))
    await screen.findByRole('heading', { level: 1, name: 'Sign in with a code' })
    type('Email', 'rider@road.lv')
    fireEvent.click(button('Send code'))
    await screen.findByRole('heading', { level: 1, name: 'Check your email' })
    expect(api.sendSignInCode).toHaveBeenCalledWith('rider@road.lv')

    // A different email goes back to the step that asks for it.
    fireEvent.click(button('Use a different email'))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Sign in with a code' }),
    ).toBeVisible()
  })

  it('resets a forgotten password with a code and signs in', async () => {
    // Checking the reset code signs the rider in before the new password is saved: the screen
    // must stay until the password is saved.
    api.resetPassword.mockImplementation(async () => {
      setSignedIn(RIDER)
      return OK
    })
    await openSignIn()
    fireEvent.click(button('Forgot password?'))
    await screen.findByRole('heading', { level: 1, name: 'Reset your password' })
    type('Email', 'rider@road.lv')
    fireEvent.click(button('Send code'))
    await screen.findByText('We sent a code to rider@road.lv. Enter it and choose a new password.')
    expect(api.sendPasswordResetCode).toHaveBeenCalledWith('rider@road.lv')

    type('Code from the email', '654321')
    type('New password (at least 8 characters)', 'brand-new-pass')
    fireEvent.click(button('Save and sign in'))

    await titled('Home')
    expect(api.resetPassword).toHaveBeenCalledWith('rider@road.lv', '654321', 'brand-new-pass')
    expect(toast()).toHaveTextContent('Password changed. Welcome back.')
  })

  it('leaves for Google, and explains when Google comes back without signing in', async () => {
    await openSignIn()
    fireEvent.click(button('Continue with Google'))
    await waitFor(() => expect(api.signInWithGoogle).toHaveBeenCalled())
  })

  it('shows the Google error from the return address', async () => {
    renderAt('/sign-in?error=access_denied&error_description=cancelled')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Signing in with Google didn't finish. Try again.",
    )
  })

  it('offline: explains that signing in needs a connection; guest still works', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await openSignIn()
    expect(
      screen.getByText('Signing in needs a connection. You can continue as a guest.'),
    ).toBeVisible()
    expect(button('Continue with Google')).toBeDisabled()
    expect(button('Sign in & ride')).toBeDisabled()
    expect(button('Continue as guest')).toBeEnabled()
  })
})

describe('Garage account card', () => {
  it('a guest gets the way to sign in', async () => {
    renderAt('/garage')
    expect(await screen.findByText("You're looking around as a guest.")).toBeVisible()
    fireEvent.click(button('Sign in or create account'))
    await titled(/Find your road/)
  })

  it('shows the signed-in email; Sign out ends this device only and returns to Sign in', async () => {
    setGuest(false)
    fake.user = RIDER
    renderAt('/garage')
    expect(await screen.findByText('Signed in as rider@road.lv')).toBeVisible()

    fireEvent.click(button('Sign out'))
    await waitFor(() => expect(api.signOut).toHaveBeenCalledWith('local'))
    setSignedIn(null)
    await titled(/Find your road/)
    expect(toast()).toHaveTextContent('Signed out.')
    expect(isGuest()).toBe(false)
  })

  it('Sign out on all devices needs the server; if it fails, the rider stays signed in', async () => {
    setGuest(false)
    fake.user = RIDER
    api.signOut.mockResolvedValue({ ok: false, error: 'network' })
    renderAt('/garage')
    await screen.findByText('Signed in as rider@road.lv')

    fireEvent.click(button('Sign out on all devices'))
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
    expect(api.signOut).toHaveBeenCalledWith('global')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Garage')
  })
})
