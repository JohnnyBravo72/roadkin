import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../app/router'
import { GUEST_STORAGE_KEY, isGuest, setGuest } from '../features/auth/guest'
import { setIntroSeen } from '../features/onboarding/introSeen'
import type { AuthUser } from '../lib/api/auth'

// The auth API, faked: tests decide every answer and when the rider is signed in.
const fake = vi.hoisted(() => ({
  user: null as AuthUser | null,
  /** The saved session is still being read: listeners hear nothing until setSignedIn(). */
  loading: false,
  listeners: new Set<(user: AuthUser | null) => void>(),
}))
const api = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  resendSignUpCode: vi.fn(),
  sendSignInCode: vi.fn(),
  verifyEmailCode: vi.fn(),
  verifySignUpCode: vi.fn(),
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
    if (!fake.loading) listener(fake.user)
    return () => fake.listeners.delete(listener)
  },
}))

// Account and profile also shows the profile card (tested in ProfileScreen.test.tsx): a saved
// profile with no photo, so it asks nothing of the network.
vi.mock('../lib/api/profile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api/profile')>()),
  getMyProfile: async () => ({
    ok: true,
    value: {
      id: 'u1',
      displayName: 'Rider',
      handle: 'rider_k7qm4x',
      handleChangedAt: null,
      bikesVisibility: 'nobody',
      ridesVisibility: 'nobody',
      hideRideEnds: true,
      avatarPath: null,
      profileVisibility: 'private',
      questProgressVisibility: 'kin',
      findableBy: 'link',
    },
  }),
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
/** Signed-in Home greets the rider (M4). */
const HOME = /^Hi\b/
/** Waits for the screen (or step) with this title. */
const titled = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const toast = () => document.querySelector('.toast-region')

beforeEach(() => {
  fake.user = null
  fake.loading = false
  fake.listeners.clear()
  for (const fn of Object.values(api)) fn.mockReset().mockResolvedValue(OK)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('where the app opens', () => {
  it('first launch (not signed in, not a guest yet) opens the intro', async () => {
    setGuest(false)
    const router = renderAt('/')
    await titled('Ride together')
    expect(router.state.location.pathname).toBe('/welcome')
  })

  it('once the intro was seen on this device, the app opens on Sign in', async () => {
    setGuest(false)
    setIntroSeen()
    renderAt('/')
    await titled(/Find your road/)
  })

  it('a signed-in rider opens on Home without the intro, even on a first launch', async () => {
    setGuest(false)
    fake.user = RIDER
    renderAt('/')
    await titled(HOME)
  })

  it('a guest opens on Home', async () => {
    renderAt('/')
    await titled('Home')
  })

  it('a signed-in rider opens on Home, and Sign in sends them there too', async () => {
    setGuest(false)
    fake.user = RIDER
    renderAt('/sign-in')
    await titled(HOME)
  })

  it('links to a screen open directly, even on first launch', async () => {
    setGuest(false)
    renderAt('/quest')
    await titled('Quest')
  })

  it('Continue as guest opens Home and is remembered', async () => {
    setGuest(false)
    setIntroSeen()
    renderAt('/')
    await h1()
    fireEvent.click(button('Continue as guest'))
    // 16 or older, also as a guest (D77).
    fireEvent.click(await screen.findByRole('button', { name: "Yes, I'm 16 or older" }))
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
    // The same words whether or not the email has an account; Google accounts have no password.
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Wrong email or password. Signed up with Google? Continue with Google instead.',
    )
    expect(api.signInWithPassword).toHaveBeenCalledWith('rider@road.lv', 'wrong-one')
  })

  it('signs in with email and password and goes Home', async () => {
    await openSignIn()
    type('Email', 'rider@road.lv')
    type('Password', 'right-password')
    fireEvent.click(button('Sign in & ride'))
    await waitFor(() => expect(api.signInWithPassword).toHaveBeenCalled())
    setSignedIn(RIDER)
    await titled(HOME)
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

  it('an unconfirmed email whose last code went out moments ago: the code step waits', async () => {
    api.signInWithPassword.mockResolvedValue({ ok: false, error: 'emailNotConfirmed' })
    api.resendSignUpCode.mockResolvedValue({ ok: true, waitSeconds: 25 })
    await openSignIn()
    type('Email', 'rider@road.lv')
    type('Password', 'right-password')
    fireEvent.click(button('Sign in & ride'))
    await titled('Check your email')
    expect(button('New code in 25 s')).toBeDisabled()

    // The password they signed in with is the account's own: nothing to save.
    type('Code from the email', '123456')
    fireEvent.click(button('Confirm'))
    await waitFor(() =>
      expect(api.verifySignUpCode).toHaveBeenCalledWith('rider@road.lv', '123456', null),
    )
  })

  it('creates an account and confirms it with the emailed code', async () => {
    await openSignIn()
    fireEvent.click(button('Create an account'))
    const title = await screen.findByRole('heading', { level: 1, name: 'Create your account' })
    // Keyboard and screen-reader users continue from the new step's heading.
    expect(title).toHaveFocus()

    type('Your name', 'Anna')
    type('Email', 'rider@road.lv')
    type('New password (at least 8 characters)', 'short')
    fireEvent.click(button('Create account'))
    expect(screen.getByRole('alert')).toHaveTextContent('Use at least 8 characters.')

    type('New password (at least 8 characters)', 'long-enough')
    fireEvent.click(button('Create account'))
    await screen.findByRole('heading', { level: 1, name: 'Check your email' })
    expect(api.signUp).toHaveBeenCalledWith('rider@road.lv', 'long-enough', 'Anna')
    expect(screen.getByText('We sent a code to rider@road.lv. Enter it here.')).toBeVisible()
    // A code was just sent: the next one waits a minute.
    expect(button(/New code in \d+ s/)).toBeDisabled()

    type('Code from the email', '12')
    fireEvent.click(button('Confirm'))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the numbers from the email.')

    api.verifySignUpCode.mockResolvedValueOnce({ ok: false, error: 'invalidCode' })
    type('Code from the email', '12 34 56')
    fireEvent.click(button('Confirm'))
    expect(await screen.findByRole('alert')).toHaveTextContent('That code is wrong or has expired')
    // A new account already has this password: nothing to save after confirming.
    expect(api.verifySignUpCode).toHaveBeenCalledWith('rider@road.lv', '123456', null)

    fireEvent.click(button('Confirm'))
    await waitFor(() => expect(api.verifySignUpCode).toHaveBeenCalledTimes(2))
    setSignedIn(RIDER)
    await titled(HOME)
    expect(api.verifyEmailCode).not.toHaveBeenCalled()
  })

  describe('signing up again with an email that was never confirmed (RK-154)', () => {
    async function signUpAgain(password: string) {
      await openSignIn()
      fireEvent.click(button('Create an account'))
      await titled('Create your account')
      type('Your name', 'Anna')
      type('Email', 'rider@road.lv')
      type('New password (at least 8 characters)', password)
      fireEvent.click(button('Create account'))
      await titled('Check your email')
    }

    it('gets a new code, and the password typed this time is saved after confirming', async () => {
      api.signUp.mockResolvedValue({ ok: true, passwordMayDiffer: true })
      await signUpAgain('second-pass')
      expect(screen.getByText('We sent a code to rider@road.lv. Enter it here.')).toBeVisible()
      expect(screen.queryByRole('alert')).toBeNull()

      type('Code from the email', '123456')
      fireEvent.click(button('Confirm'))
      await waitFor(() =>
        expect(api.verifySignUpCode).toHaveBeenCalledWith('rider@road.lv', '123456', 'second-pass'),
      )
      setSignedIn(RIDER)
      await titled(HOME)
    })

    it("within Supabase's minute: the code step counts down from the time left", async () => {
      api.signUp.mockResolvedValue({ ok: true, waitSeconds: 42, passwordMayDiffer: true })
      await signUpAgain('second-pass')
      expect(button('New code in 42 s')).toBeDisabled()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('asking for a new code too soon counts down instead of failing', async () => {
      api.signUp.mockResolvedValue({ ok: true, waitSeconds: 1, passwordMayDiffer: true })
      api.resendSignUpCode.mockResolvedValue({ ok: true, waitSeconds: 30 })
      await signUpAgain('second-pass')
      const resend = await screen.findByRole(
        'button',
        { name: 'Send a new code' },
        { timeout: 3000 },
      )
      fireEvent.click(resend)
      expect(await screen.findByRole('button', { name: 'New code in 30 s' })).toBeDisabled()
      expect(api.resendSignUpCode).toHaveBeenCalledWith('rider@road.lv')
      // Nothing went out, so no "New code sent." and no error.
      expect(screen.queryByText('New code sent.')).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    })

    it('a password that could not be saved: signed in anyway, and told how to set it', async () => {
      api.signUp.mockResolvedValue({ ok: true, passwordMayDiffer: true })
      api.verifySignUpCode.mockImplementation(async () => {
        setSignedIn(RIDER)
        return { ok: true, passwordNotSaved: true }
      })
      await signUpAgain('second-pass')
      type('Code from the email', '123456')
      fireEvent.click(button('Confirm'))
      await titled(HOME)
      await waitFor(() =>
        expect(toast()).toHaveTextContent(
          "Your new password wasn't saved. You can set it with a password reset.",
        ),
      )
    })
  })

  it('after any sign-up, points to signing in in case the email already has an account', async () => {
    // Supabase answers a sign-up for an existing account like a new one, but sends no code.
    await openSignIn()
    fireEvent.click(button('Create an account'))
    await titled('Create your account')
    type('Your name', 'Anna')
    type('Email', 'rider@road.lv')
    type('New password (at least 8 characters)', 'long-enough')
    fireEvent.click(button('Create account'))
    await titled('Check your email')

    expect(screen.getByText('We sent a code to rider@road.lv. Enter it here.')).toBeVisible()
    expect(
      screen.getByText(
        "No code after a few minutes? Check your spam folder. If this email already has a RoadKin account (for example through Google), we don't send a code: sign in instead.",
      ),
    ).toBeVisible()
    fireEvent.click(button('Sign in instead'))
    await titled(/Find your road/)
    // The email is kept, ready for Google, a password, a sign-in code or a reset.
    expect(screen.getByLabelText('Email')).toHaveValue('rider@road.lv')
  })

  it('signs in with an emailed code instead of a password', async () => {
    await openSignIn()
    fireEvent.click(button('Email me a sign-in code instead'))
    await screen.findByRole('heading', { level: 1, name: 'Sign in with a code' })
    type('Email', 'rider@road.lv')
    fireEvent.click(button('Send code'))
    await screen.findByRole('heading', { level: 1, name: 'Check your email' })
    expect(api.sendSignInCode).toHaveBeenCalledWith('rider@road.lv')
    // A sign-in code is sent for any email, so only the spam folder needs mentioning.
    expect(screen.getByText('No code after a few minutes? Check your spam folder.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Sign in instead' })).toBeNull()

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
    // The same for every address, as is the whole step (e2e/resetPrivacy.spec.ts).
    expect(
      screen.getByText(
        'No code after a few minutes? Check your spam folder and the address, or try again later. We only send a code to an email that has a RoadKin account.',
      ),
    ).toBeVisible()
    expect(button(/New code in \d+ s/)).toBeDisabled()

    type('Code from the email', '654321')
    type('New password (at least 8 characters)', 'brand-new-pass')
    fireEvent.click(button('Save and sign in'))

    await titled(HOME)
    expect(api.resetPassword).toHaveBeenCalledWith('rider@road.lv', '654321', 'brand-new-pass')
    expect(toast()).toHaveTextContent('Password changed. Welcome back.')
  })

  it('leaves for Google, and explains when Google comes back without signing in', async () => {
    await openSignIn()
    fireEvent.click(button('Continue with Google'))
    await waitFor(() => expect(api.signInWithGoogle).toHaveBeenCalled())
  })

  it('explains a Google return that failed (marked by src/features/auth/authRedirect.ts)', async () => {
    renderAt('/sign-in?google=failed')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Signing in with Google didn't finish. Try again.",
    )
  })

  it('explains an expired or already used Google sign-in', async () => {
    renderAt('/sign-in?google=expired')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That Google sign-in had expired or was already used. Try again.',
    )
  })

  it('a rider who is signed in after all goes Home without a message', async () => {
    fake.user = RIDER
    renderAt('/sign-in?google=expired')
    await titled(HOME)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('back from Google, shows nothing until the session is read', async () => {
    fake.loading = true
    renderAt('/sign-in?code=one-time-code')
    // Give the screen time to render: it should stay empty, not flash the form.
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull()

    setSignedIn(RIDER)
    await titled(HOME)
  })

  it('back from Google with a code that could not be used: explains it', async () => {
    fake.loading = true
    renderAt('/sign-in?code=one-time-code')
    setSignedIn(null)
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

  it('has no SOS pill; every step ends with "Emergency? Call 112", which dials 112', async () => {
    const dials112 = () =>
      expect(screen.getByRole('link', { name: 'Emergency? Call 112' })).toHaveAttribute(
        'href',
        'tel:112',
      )
    await openSignIn()
    expect(screen.queryByRole('button', { name: 'SOS, get help', hidden: true })).toBeNull()
    dials112()

    for (const [open, title] of [
      ['Create an account', 'Create your account'],
      ['Email me a sign-in code instead', 'Sign in with a code'],
      ['Forgot password?', 'Reset your password'],
    ] as const) {
      fireEvent.click(button(open))
      await titled(title)
      dials112()
      if (open !== 'Forgot password?') {
        fireEvent.click(button('Back to sign in'))
        await titled(/Find your road/)
      }
    }

    // The step after the reset code is sent (code and new password).
    type('Email', 'rider@road.lv')
    fireEvent.click(button('Send code'))
    await screen.findByText('We sent a code to rider@road.lv. Enter it and choose a new password.')
    dials112()
    expect(screen.queryByRole('button', { name: 'SOS, get help', hidden: true })).toBeNull()
  })

  it('the code step ends with "Emergency? Call 112" too', async () => {
    await openSignIn()
    fireEvent.click(button('Email me a sign-in code instead'))
    await titled('Sign in with a code')
    type('Email', 'rider@road.lv')
    fireEvent.click(button('Send code'))
    await titled('Check your email')
    expect(screen.getByRole('link', { name: 'Emergency? Call 112' })).toHaveAttribute(
      'href',
      'tel:112',
    )
  })
})

describe('Settings › Account and profile', () => {
  it('a guest gets the way to sign in', async () => {
    renderAt('/settings/account')
    expect(await screen.findByText("You're looking around as a guest.")).toBeVisible()
    fireEvent.click(button('Sign in or create account'))
    await titled(/Find your road/)
  })

  it('shows the signed-in email; Sign out ends this device only and returns to Sign in', async () => {
    setGuest(false)
    fake.user = RIDER
    // Like supabase-js: the session ends (and listeners hear it) before signOut() resolves.
    api.signOut.mockImplementation(async () => {
      setSignedIn(null)
      return OK
    })
    renderAt('/settings/account')
    expect(await screen.findByText('rider@road.lv')).toBeVisible()

    fireEvent.click(button('Sign out'))
    await titled(/Find your road/)
    expect(api.signOut).toHaveBeenCalledWith('local')
    expect(toast()).toHaveTextContent('Signed out.')
    expect(isGuest()).toBe(false)
  })

  it('Sign out on all devices needs the server; if it fails, the rider stays signed in', async () => {
    setGuest(false)
    fake.user = RIDER
    api.signOut.mockResolvedValue({ ok: false, error: 'network' })
    renderAt('/settings/account')
    await screen.findByText('rider@road.lv')

    fireEvent.click(button('Sign out on all devices'))
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
    expect(api.signOut).toHaveBeenCalledWith('global')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Account and profile')
  })
})
