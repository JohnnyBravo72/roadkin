import {
  isAuthRetryableFetchError,
  isAuthWeakPasswordError,
  type AuthError,
} from '@supabase/supabase-js'
import { supabase } from '../supabase'

/**
 * Sign-in for RoadKin (docs/ARCHITECTURE.md §6). Email sign-up confirmation, passwordless
 * sign-in and password reset all use a code from the email, typed into the app; only Google
 * leaves the app and comes back (to the Sign in screen).
 */

/** What went wrong, as a key under `auth.errors` in the language files. */
export type AuthErrorKey =
  | 'invalidCredentials'
  | 'emailNotConfirmed'
  | 'invalidCode'
  | 'tooManyRequests'
  | 'weakPassword'
  | 'samePassword'
  | 'emailNotAllowed'
  | 'invalidEmail'
  | 'unavailable'
  | 'network'
  | 'unknown'

export type AuthResult = { ok: true } | { ok: false; error: AuthErrorKey }

export interface AuthUser {
  id: string
  email: string | null
}

export type SignOutScope = 'local' | 'global'

/** Maps a Supabase Auth error (or a failed request) to a message key. */
export function authErrorKey(error: unknown): AuthErrorKey {
  if (isAuthRetryableFetchError(error) || error instanceof TypeError) return 'network'
  if (isAuthWeakPasswordError(error)) return 'weakPassword'
  const { code, status } = (error ?? {}) as Partial<Pick<AuthError, 'code' | 'status'>>
  switch (code) {
    case 'invalid_credentials':
      return 'invalidCredentials'
    case 'email_not_confirmed':
      return 'emailNotConfirmed'
    case 'otp_expired':
      return 'invalidCode'
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'tooManyRequests'
    case 'weak_password':
      return 'weakPassword'
    case 'same_password':
      return 'samePassword'
    case 'email_address_not_authorized':
      return 'emailNotAllowed'
    case 'email_address_invalid':
      return 'invalidEmail'
    case 'provider_disabled':
    case 'email_provider_disabled':
    case 'signup_disabled':
    case 'otp_disabled':
      return 'unavailable'
  }
  if (status === 429) return 'tooManyRequests'
  return 'unknown'
}

/** An address inside the app, e.g. appUrl('sign-in') → https://…/roadkin/sign-in. */
export function appUrl(path = ''): string {
  return new URL(`${import.meta.env.BASE_URL}${path}`, window.location.origin).toString()
}

async function run(call: () => Promise<{ error: unknown }>): Promise<AuthResult> {
  try {
    const { error } = await call()
    return error ? { ok: false, error: authErrorKey(error) } : { ok: true }
  } catch (error) {
    return { ok: false, error: authErrorKey(error) }
  }
}

export function signInWithPassword(email: string, password: string): Promise<AuthResult> {
  return run(() => supabase().auth.signInWithPassword({ email, password }))
}

/** Creates the account; the email brings a code that confirms it (verifyEmailCode). */
export function signUp(email: string, password: string): Promise<AuthResult> {
  return run(() => supabase().auth.signUp({ email, password }))
}

/** Sends the sign-up code again (also after "email not confirmed" on sign-in). */
export function resendSignUpCode(email: string): Promise<AuthResult> {
  return run(() => supabase().auth.resend({ type: 'signup', email }))
}

/** Passwordless: emails a sign-in code, creating the account if the address is new. */
export function sendSignInCode(email: string): Promise<AuthResult> {
  return run(() => supabase().auth.signInWithOtp({ email, options: { shouldCreateUser: true } }))
}

/** Confirms a sign-up code or a sign-in code and signs in. */
export function verifyEmailCode(email: string, code: string): Promise<AuthResult> {
  return run(() => supabase().auth.verifyOtp({ email, token: code, type: 'email' }))
}

export function sendPasswordResetCode(email: string): Promise<AuthResult> {
  return run(() => supabase().auth.resetPasswordForEmail(email))
}

/** Checks the reset code (which signs in) and sets the new password. */
export async function resetPassword(
  email: string,
  code: string,
  newPassword: string,
): Promise<AuthResult> {
  const verified = await run(() =>
    supabase().auth.verifyOtp({ email, token: code, type: 'recovery' }),
  )
  if (!verified.ok) return verified
  return run(() => supabase().auth.updateUser({ password: newPassword }))
}

/** Leaves the app for Google; Google sends the rider back to the Sign in screen. */
export function signInWithGoogle(): Promise<AuthResult> {
  return run(() =>
    supabase().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: appUrl('sign-in') },
    }),
  )
}

/**
 * 'local' signs out this device, even offline (the session is removed before the server is
 * told). 'global' also ends every other session, which needs the network.
 */
export function signOut(scope: SignOutScope): Promise<AuthResult> {
  return run(() => supabase().auth.signOut({ scope }))
}

/** Calls the listener with the signed-in rider (or null) now and after every change. */
export function onAuthChange(listener: (user: AuthUser | null) => void): () => void {
  const { data } = supabase().auth.onAuthStateChange((_event, session) => {
    listener(session ? { id: session.user.id, email: session.user.email ?? null } : null)
  })
  return () => data.subscription.unsubscribe()
}
