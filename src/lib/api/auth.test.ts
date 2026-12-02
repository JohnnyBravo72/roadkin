import { AuthApiError, AuthRetryableFetchError, AuthWeakPasswordError } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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
vi.mock('../supabase', () => ({ supabase: () => ({ auth }), hasSupabaseConfig: () => true }))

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
      options: { shouldCreateUser: true },
    })
    expect(auth.resend).toHaveBeenCalledWith({ type: 'signup', email: 'a@b.lv' })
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

  it('sends Google back to the Sign in screen inside the app', async () => {
    auth.signInWithOAuth.mockResolvedValue(ok)
    await api.signInWithGoogle()
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/sign-in` },
    })
  })

  it('signs out this device or all devices', async () => {
    auth.signOut.mockResolvedValue({ error: null })
    await api.signOut('local')
    await api.signOut('global')
    expect(auth.signOut).toHaveBeenNthCalledWith(1, { scope: 'local' })
    expect(auth.signOut).toHaveBeenNthCalledWith(2, { scope: 'global' })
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
    stop()

    expect(listener).toHaveBeenNthCalledWith(1, { id: 'u1', email: 'a@b.lv' })
    expect(listener).toHaveBeenNthCalledWith(2, null)
    expect(unsubscribe).toHaveBeenCalled()
  })
})
