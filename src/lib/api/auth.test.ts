import { AuthApiError, AuthRetryableFetchError, AuthWeakPasswordError } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../i18n'

// A fake Supabase client: records calls and answers with whatever the test sets.
const auth = {
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  resend: vi.fn(),
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
  signInWithOAuth: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChange: vi.fn(),
}
vi.mock('../supabase', () => ({
  supabase: () => ({ auth }),
  hasSupabaseConfig: () => true,
  sessionStorageKey: () => 'sb-test-auth-token',
}))

const api = await import('./auth')

const ok = { data: {}, error: null }

describe('authErrorKey', () => {
  it.each([
    ['invalid_credentials', 'invalidCredentials'],
    ['email_not_confirmed', 'emailNotConfirmed'],
    ['otp_expired', 'invalidCode'],
    ['over_email_send_rate_limit', 'tooManyRequests'],
    ['over_request_rate_limit', 'tooManyRequests'],
    ['same_password', 'samePassword'],
    ['email_address_not_authorized', 'emailNotAllowed'],
    ['email_address_invalid', 'invalidEmail'],
    ['provider_disabled', 'unavailable'],
    ['something_new', 'unknown'],
  ])('%s → %s', (code, key) => {
    expect(api.authErrorKey(new AuthApiError('x', 400, code))).toBe(key)
  })

  it('treats a 429 without a known code as too many requests', () => {
    expect(api.authErrorKey(new AuthApiError('x', 429, undefined))).toBe('tooManyRequests')
  })

  it('reports network failures and weak passwords', () => {
    expect(api.authErrorKey(new AuthRetryableFetchError('offline', 0))).toBe('network')
    expect(api.authErrorKey(new TypeError('Failed to fetch'))).toBe('network')
    expect(api.authErrorKey(new AuthWeakPasswordError('weak', 422, ['length']))).toBe(
      'weakPassword',
    )
  })
})

/** Supabase's answer when this address had an email less than a minute ago. */
const waitError = (seconds: number) =>
  new AuthApiError(
    `For security purposes, you can only request this after ${seconds} seconds.`,
    429,
    'over_email_send_rate_limit',
  )
/** The project-wide hourly email limit: no code went out. */
const hourlyLimit = new AuthApiError('email rate limit exceeded', 429, 'over_email_send_rate_limit')

describe('codeWaitSeconds', () => {
  it("reads the address's wait from Supabase's message", () => {
    expect(api.codeWaitSeconds(waitError(42))).toBe(42)
    expect(
      api.codeWaitSeconds(
        new AuthApiError(
          'you can only request this after 1 second.',
          429,
          'over_email_send_rate_limit',
        ),
      ),
    ).toBe(1)
    expect(api.codeWaitSeconds(waitError(0))).toBe(1)
  })

  it('is null for the hourly limit and for anything else', () => {
    expect(api.codeWaitSeconds(hourlyLimit)).toBeNull()
    expect(
      api.codeWaitSeconds(
        new AuthApiError('only after 42 seconds', 429, 'over_request_rate_limit'),
      ),
    ).toBeNull()
    expect(api.codeWaitSeconds(new TypeError('Failed to fetch'))).toBeNull()
    expect(api.codeWaitSeconds(null)).toBeNull()
  })
})

describe('auth API', () => {
  beforeEach(() => {
    for (const fn of Object.values(auth)) fn.mockReset()
  })

  it('turns Supabase answers into ok or an error key, never throwing', async () => {
    auth.signInWithPassword.mockResolvedValue(ok)
    expect(await api.signInWithPassword('a@b.lv', 'secret123')).toEqual({ ok: true })

    auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: new AuthApiError('bad', 400, 'invalid_credentials'),
    })
    expect(await api.signInWithPassword('a@b.lv', 'wrong')).toEqual({
      ok: false,
      error: 'invalidCredentials',
    })

    auth.signInWithPassword.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await api.signInWithPassword('a@b.lv', 'x')).toEqual({ ok: false, error: 'network' })
  })

  it('confirms sign-up and sign-in codes as email codes', async () => {
    auth.verifyOtp.mockResolvedValue(ok)
    await api.verifyEmailCode('a@b.lv', '123456')
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: 'a@b.lv', token: '123456', type: 'email' })
  })

  it('sends a sign-in code that may create the account, and resends sign-up codes', async () => {
    auth.signInWithOtp.mockResolvedValue(ok)
    auth.resend.mockResolvedValue(ok)
    await api.sendSignInCode('a@b.lv')
    await api.resendSignUpCode('a@b.lv')
    expect(auth.signInWithOtp).toHaveBeenCalledWith({
      email: 'a@b.lv',
      options: { shouldCreateUser: true, data: { language: 'en' } },
    })
    expect(auth.resend).toHaveBeenCalledWith({ type: 'signup', email: 'a@b.lv' })
  })

  describe('signing up', () => {
    /** The user in Supabase's sign-up answer, with the two times that tell a repeat apart. */
    const answer = (createdAt: string, sentAt: string) => ({
      data: {
        user: { id: 'u1', created_at: createdAt, confirmation_sent_at: sentAt },
        session: null,
      },
      error: null,
    })
    const failed = (error: unknown) => ({ data: { user: null, session: null }, error })

    it('a new account: its code went out with it, nothing to save later', async () => {
      auth.signUp.mockResolvedValue(answer('2026-12-04T08:00:00.000Z', '2026-12-04T08:00:00.120Z'))
      expect(await api.signUp('a@b.lv', 'secret123', 'Anna')).toEqual({
        ok: true,
        passwordMayDiffer: false,
      })
      expect(auth.signUp).toHaveBeenCalledWith({
        email: 'a@b.lv',
        password: 'secret123',
        options: { data: { language: 'en', full_name: 'Anna' } },
      })
    })

    it("a confirmed address: Supabase's made-up answer looks like a new account", async () => {
      auth.signUp.mockResolvedValue(answer('2026-12-04T08:00:00Z', '2026-12-04T08:00:00Z'))
      expect(await api.signUp('a@b.lv', 'secret123', 'Anna')).toEqual({
        ok: true,
        passwordMayDiffer: false,
      })
    })

    it('an unconfirmed address signed up again: a new code, and this password to save', async () => {
      auth.signUp.mockResolvedValue(answer('2026-12-01T19:30:00Z', '2026-12-04T08:00:00Z'))
      expect(await api.signUp('a@b.lv', 'secret123', 'Anna')).toEqual({
        ok: true,
        passwordMayDiffer: true,
      })
    })

    it('again within the minute: the last code stands, with the time left', async () => {
      auth.signUp.mockResolvedValue(failed(waitError(42)))
      expect(await api.signUp('a@b.lv', 'secret123', 'Anna')).toEqual({
        ok: true,
        waitSeconds: 42,
        passwordMayDiffer: true,
      })
    })

    it('the hourly email limit and other failures stay errors', async () => {
      auth.signUp.mockResolvedValue(failed(hourlyLimit))
      expect(await api.signUp('a@b.lv', 'secret123', 'Anna')).toEqual({
        ok: false,
        error: 'tooManyRequests',
      })
      auth.signUp.mockRejectedValue(new TypeError('Failed to fetch'))
      expect(await api.signUp('a@b.lv', 'secret123', 'Anna')).toEqual({
        ok: false,
        error: 'network',
      })
    })

    it('a new sign-up code within the minute is a wait, not an error', async () => {
      auth.resend.mockResolvedValue({ data: {}, error: waitError(17) })
      expect(await api.resendSignUpCode('a@b.lv')).toEqual({ ok: true, waitSeconds: 17 })
      auth.resend.mockResolvedValue({ data: {}, error: hourlyLimit })
      expect(await api.resendSignUpCode('a@b.lv')).toEqual({ ok: false, error: 'tooManyRequests' })
      auth.resend.mockRejectedValue(new TypeError('Failed to fetch'))
      expect(await api.resendSignUpCode('a@b.lv')).toEqual({ ok: false, error: 'network' })
    })
  })

  describe('confirming a sign-up code', () => {
    beforeEach(() => auth.verifyOtp.mockResolvedValue(ok))

    it('only confirms when there is no password to save', async () => {
      expect(await api.verifySignUpCode('a@b.lv', '123456', null)).toEqual({ ok: true })
      expect(auth.verifyOtp).toHaveBeenCalledWith({
        email: 'a@b.lv',
        token: '123456',
        type: 'email',
      })
      expect(auth.updateUser).not.toHaveBeenCalled()
    })

    it("then saves a repeated sign-up's password; the same one as before is fine", async () => {
      auth.updateUser.mockResolvedValue(ok)
      expect(await api.verifySignUpCode('a@b.lv', '123456', 'second-pass')).toEqual({ ok: true })
      expect(auth.updateUser).toHaveBeenCalledWith({ password: 'second-pass' })
      expect(auth.verifyOtp.mock.invocationCallOrder[0]).toBeLessThan(
        auth.updateUser.mock.invocationCallOrder[0],
      )

      auth.updateUser.mockResolvedValue({
        data: {},
        error: new AuthApiError('same', 422, 'same_password'),
      })
      expect(await api.verifySignUpCode('a@b.lv', '123456', 'first-pass')).toEqual({ ok: true })
    })

    it('stays signed in when the password cannot be saved, and says so', async () => {
      auth.updateUser.mockResolvedValue({
        data: {},
        error: new AuthApiError('need it', 400, 'current_password_required'),
      })
      expect(await api.verifySignUpCode('a@b.lv', '123456', 'second-pass')).toEqual({
        ok: true,
        passwordNotSaved: true,
      })
      auth.updateUser.mockRejectedValue(new TypeError('Failed to fetch'))
      expect(await api.verifySignUpCode('a@b.lv', '123456', 'second-pass')).toEqual({
        ok: true,
        passwordNotSaved: true,
      })
    })

    it('saves nothing when the code is wrong', async () => {
      auth.verifyOtp.mockResolvedValue({
        data: {},
        error: new AuthApiError('x', 403, 'otp_expired'),
      })
      expect(await api.verifySignUpCode('a@b.lv', '000000', 'second-pass')).toEqual({
        ok: false,
        error: 'invalidCode',
      })
      expect(auth.updateUser).not.toHaveBeenCalled()
    })
  })

  describe('asking for a password-reset code', () => {
    it('answers alike whether or not the address has an account', async () => {
      // Supabase refuses these only for an address it is really emailing.
      for (const refusal of [waitError(42), hourlyLimit]) {
        auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: refusal })
        expect(await api.sendPasswordResetCode('a@b.lv')).toEqual({ ok: true })
      }
      auth.resetPasswordForEmail.mockResolvedValue(ok)
      expect(await api.sendPasswordResetCode('a@b.lv')).toEqual({ ok: true })
      expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('a@b.lv')
    })

    it('still reports what any address would get: a bad address, the request limit, no network', async () => {
      auth.resetPasswordForEmail.mockResolvedValue({
        data: {},
        error: new AuthApiError('x', 400, 'email_address_invalid'),
      })
      expect(await api.sendPasswordResetCode('a@b')).toEqual({ ok: false, error: 'invalidEmail' })
      auth.resetPasswordForEmail.mockResolvedValue({
        data: {},
        error: new AuthApiError('x', 429, 'over_request_rate_limit'),
      })
      expect(await api.sendPasswordResetCode('a@b.lv')).toEqual({
        ok: false,
        error: 'tooManyRequests',
      })
      auth.resetPasswordForEmail.mockRejectedValue(new TypeError('Failed to fetch'))
      expect(await api.sendPasswordResetCode('a@b.lv')).toEqual({ ok: false, error: 'network' })
    })
  })

  it('resets a password with the recovery code, then saves the new password', async () => {
    auth.verifyOtp.mockResolvedValue(ok)
    auth.updateUser.mockResolvedValue(ok)
    expect(await api.resetPassword('a@b.lv', '654321', 'new-password')).toEqual({ ok: true })
    expect(auth.verifyOtp).toHaveBeenCalledWith({
      email: 'a@b.lv',
      token: '654321',
      type: 'recovery',
    })
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'new-password' })
  })

  it('does not change the password when the reset code is wrong', async () => {
    auth.verifyOtp.mockResolvedValue({ data: {}, error: new AuthApiError('x', 403, 'otp_expired') })
    expect(await api.resetPassword('a@b.lv', '000000', 'new-password')).toEqual({
      ok: false,
      error: 'invalidCode',
    })
    expect(auth.updateUser).not.toHaveBeenCalled()
  })

  it('gives a new account the language the rider is using', async () => {
    auth.signInWithOtp.mockResolvedValue(ok)
    auth.signUp.mockResolvedValue({ data: { user: null, session: null }, error: null })
    await i18n.changeLanguage('ru')
    await api.sendSignInCode('a@b.lv')
    await api.signUp('a@b.lv', 'secret123', 'Anna')
    expect(auth.signInWithOtp).toHaveBeenCalledWith(
      expect.objectContaining({ options: { shouldCreateUser: true, data: { language: 'ru' } } }),
    )
    expect(auth.signUp).toHaveBeenCalledWith(
      expect.objectContaining({ options: { data: { language: 'ru', full_name: 'Anna' } } }),
    )
  })

  it('saves the language on the account as user metadata', async () => {
    auth.updateUser.mockResolvedValue(ok)
    expect(await api.saveAccountLanguage('lv')).toEqual({ ok: true })
    expect(auth.updateUser).toHaveBeenCalledWith({ data: { language: 'lv' } })

    auth.updateUser.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await api.saveAccountLanguage('ru')).toEqual({ ok: false, error: 'network' })
  })

  it('sends Google back to the Sign in screen inside the app', async () => {
    auth.signInWithOAuth.mockResolvedValue(ok)
    await api.signInWithGoogle()
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/sign-in` },
    })
  })

  it('from the Android app, sends Google back to the app itself', async () => {
    const nativePromise = vi.fn(async () => ({ scheme: 'lv.roadkin.app' }))
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true, nativePromise })
    auth.signInWithOAuth.mockResolvedValue(ok)
    await api.signInWithGoogle()
    vi.unstubAllGlobals()
    expect(auth.signInWithOAuth).toHaveBeenLastCalledWith({
      provider: 'google',
      options: { redirectTo: 'lv.roadkin.app://sign-in' },
    })
  })

  it('signs out this device or all devices', async () => {
    auth.signOut.mockResolvedValue({ error: null })
    await api.signOut('local')
    await api.signOut('global')
    expect(auth.signOut).toHaveBeenNthCalledWith(1, { scope: 'local' })
    expect(auth.signOut).toHaveBeenNthCalledWith(2, { scope: 'global' })
  })

  it('keeps the rider signed in when the app opens without a network, until the server says no', () => {
    const keep = (expiresAt: number) =>
      localStorage.setItem(
        'sb-test-auth-token',
        JSON.stringify({
          user: { id: 'u1', email: 'a@b.lv', user_metadata: { language: 'lv' } },
          refresh_token: 'r',
          expires_at: Math.floor(expiresAt / 1000),
        }),
      )
    let callback: (event: string, session: unknown) => void = () => {}
    auth.onAuthStateChange.mockImplementation((cb) => {
      callback = cb
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    })
    const rider = { id: 'u1', email: 'a@b.lv', language: 'lv' }

    // The token has run out: the rider is known at once, and still when renewing it failed.
    keep(Date.now() - 3_600_000)
    const listener = vi.fn()
    api.onAuthChange(listener)
    expect(listener.mock.calls).toEqual([[rider]])
    callback('INITIAL_SESSION', null)
    expect(listener).toHaveBeenLastCalledWith(rider)

    // The server ended the session: the library removes it and says so.
    localStorage.removeItem('sb-test-auth-token')
    callback('SIGNED_OUT', null)
    expect(listener).toHaveBeenLastCalledWith(null)

    // A token that is still good is left to the library.
    keep(Date.now() + 3_600_000)
    const later = vi.fn()
    api.onAuthChange(later)
    expect(later).not.toHaveBeenCalled()

    // Nothing kept: nobody is signed in.
    localStorage.clear()
    callback('INITIAL_SESSION', null)
    expect(later).toHaveBeenLastCalledWith(null)
  })

  it('reports the signed-in rider (or nobody) on every change', () => {
    const unsubscribe = vi.fn()
    let callback: (event: string, session: unknown) => void = () => {}
    auth.onAuthStateChange.mockImplementation((cb) => {
      callback = cb
      return { data: { subscription: { unsubscribe } } }
    })
    const listener = vi.fn()
    const stop = api.onAuthChange(listener)

    callback('SIGNED_IN', { user: { id: 'u1', email: 'a@b.lv' } })
    callback('SIGNED_OUT', null)
    callback('SIGNED_IN', {
      user: { id: 'u1', email: 'a@b.lv', user_metadata: { language: 'ru' } },
    })
    // Riders can edit their own metadata: only a text counts as a language.
    callback('USER_UPDATED', {
      user: { id: 'u1', email: 'a@b.lv', user_metadata: { language: 7 } },
    })
    // How the account signs in, for Settings › Account and profile.
    callback('SIGNED_IN', {
      user: { id: 'u1', email: 'a@b.lv', app_metadata: { providers: ['email', 'google', 3] } },
    })
    stop()

    expect(listener).toHaveBeenNthCalledWith(1, { id: 'u1', email: 'a@b.lv' })
    expect(listener).toHaveBeenNthCalledWith(2, null)
    expect(listener).toHaveBeenNthCalledWith(3, { id: 'u1', email: 'a@b.lv', language: 'ru' })
    expect(listener).toHaveBeenNthCalledWith(4, { id: 'u1', email: 'a@b.lv' })
    expect(listener).toHaveBeenNthCalledWith(5, {
      id: 'u1',
      email: 'a@b.lv',
      providers: ['email', 'google'],
    })
    expect(unsubscribe).toHaveBeenCalled()
  })
})
