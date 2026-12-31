import {
  isAuthRetryableFetchError,
  isAuthWeakPasswordError,
  type AuthError,
  type User,
} from '@supabase/supabase-js'
import { currentSubscription } from '../../features/push/thisPhone'
import { inNativeApp, nativeAddress } from '../nativeApp'
import i18n from '../../i18n'
import { DEFAULT_LANGUAGE } from '../../i18n/languages'
import { sessionStorageKey, supabase } from '../supabase'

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

type Failed = { ok: false; error: AuthErrorKey }

export type AuthResult = { ok: true } | Failed

/**
 * A code request that worked. `waitSeconds`: Supabase sends an address one email a minute, and
 * this address had one moments ago. That code still works; the next may go out after this wait.
 */
export type CodeResult = { ok: true; waitSeconds?: number } | Failed

/**
 * `passwordMayDiffer`: the account already existed, unconfirmed, so Supabase kept the password
 * from the first sign-up (verifySignUpCode saves this one).
 */
export type SignUpResult = { ok: true; waitSeconds?: number; passwordMayDiffer: boolean } | Failed

/** `passwordNotSaved`: signed in, but the password from a repeated sign-up couldn't be saved. */
export type VerifySignUpResult = { ok: true; passwordNotSaved?: boolean } | Failed

export interface AuthUser {
  id: string
  email: string | null
  /**
   * The language saved on the account (user metadata `language`), which the auth email
   * templates read (PROJECT_PLAN.md M2, decision X). Missing until the app first saves it.
   */
  language?: string
  /** How the account signs in (app metadata `providers`): 'email', 'google'. */
  providers?: string[]
}

/**
 * The rider's language for a new account: Supabase saves it before rendering the first email,
 * so the confirmation or sign-in code arrives in the language the rider is using.
 */
function newAccountData(): { language: string } {
  return { language: i18n.resolvedLanguage ?? DEFAULT_LANGUAGE }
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

/**
 * The seconds this address must wait for another email (Supabase: "For security purposes, you
 * can only request this after 42 seconds."), else null. The project-wide hourly limit uses the
 * same code with another message ("email rate limit exceeded"): no code went out then.
 */
export function codeWaitSeconds(error: unknown): number | null {
  const { code, message } = (error ?? {}) as Partial<Pick<AuthError, 'code' | 'message'>>
  if (code !== 'over_email_send_rate_limit' || typeof message !== 'string') return null
  const seconds = /after (\d+) seconds?/i.exec(message)
  return seconds ? Math.max(1, Number(seconds[1])) : null
}

/**
 * Supabase answers a repeated sign-up of an unconfirmed address with that account: created
 * earlier, its newest code sent now. A new account's code goes out within a second of it, and
 * the made-up answer for a confirmed address (ARCHITECTURE.md §6) has both times equal.
 */
const REPEAT_AFTER_MS = 5000

function isRepeatSignUp(user: User | null): boolean {
  const created = Date.parse(user?.created_at ?? '')
  const sent = Date.parse(user?.confirmation_sent_at ?? '')
  return sent - created > REPEAT_AFTER_MS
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

/** Supabase's answer to a code request: the one-minute wait means the last code still stands. */
function codeResult(error: unknown): CodeResult {
  if (!error) return { ok: true }
  const waitSeconds = codeWaitSeconds(error)
  return waitSeconds === null
    ? { ok: false, error: authErrorKey(error) }
    : { ok: true, waitSeconds }
}

/**
 * Creates the account; the email brings a code that confirms it (verifySignUpCode). Signing up
 * again with an address that was never confirmed sends a new code for that same account.
 */
export async function signUp(
  email: string,
  password: string,
  /** What other riders see; the database makes the profile with it (`full_name`, as from Google). */
  name: string,
): Promise<SignUpResult> {
  try {
    const { data, error } = await supabase().auth.signUp({
      email,
      password,
      options: { data: { ...newAccountData(), full_name: name } },
    })
    const sent = codeResult(error)
    if (!sent.ok) return sent
    // Only an existing account is made to wait, so a wait means a repeated sign-up too.
    const repeat = sent.waitSeconds !== undefined || isRepeatSignUp(data.user)
    return { ...sent, passwordMayDiffer: repeat }
  } catch (error) {
    return { ok: false, error: authErrorKey(error) }
  }
}

/** Sends the sign-up code again (also after "email not confirmed" on sign-in). */
export async function resendSignUpCode(email: string): Promise<CodeResult> {
  try {
    const { error } = await supabase().auth.resend({ type: 'signup', email })
    return codeResult(error)
  } catch (error) {
    return { ok: false, error: authErrorKey(error) }
  }
}

/**
 * Passwordless: emails a sign-in code, creating the account if the address is new. A new
 * account gets the rider's language at once; an existing one keeps its own (Supabase ignores
 * `data` then).
 */
export function sendSignInCode(email: string): Promise<AuthResult> {
  return run(() =>
    supabase().auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, data: newAccountData() },
    }),
  )
}

/** Confirms a sign-up code or a sign-in code and signs in. */
export function verifyEmailCode(email: string, code: string): Promise<AuthResult> {
  return run(() => supabase().auth.verifyOtp({ email, token: code, type: 'email' }))
}

/**
 * Confirms a sign-up code and signs in. After a repeated sign-up Supabase kept the first
 * sign-up's password, not knowing who typed it; now that the code proves the email is theirs,
 * `newPassword` (the one typed this time) is saved. Being the same as before is fine.
 */
export async function verifySignUpCode(
  email: string,
  code: string,
  newPassword: string | null,
): Promise<VerifySignUpResult> {
  const verified = await verifyEmailCode(email, code)
  if (!verified.ok || newPassword === null) return verified
  const saved = await run(() => supabase().auth.updateUser({ password: newPassword }))
  return saved.ok || saved.error === 'samePassword'
    ? { ok: true }
    : { ok: true, passwordNotSaved: true }
}

/**
 * Emails a password-reset code. Supabase answers an address with no account as if it had sent
 * one, but refuses with `over_email_send_rate_limit` only an address it is really emailing:
 * within a minute of its last email, or while the project's hourly email limit is used up. That
 * refusal is answered here like a sent code (within the minute, the last code still works), so
 * the reset step looks the same for every address and never reveals an account.
 */
export async function sendPasswordResetCode(email: string): Promise<AuthResult> {
  try {
    const { error } = await supabase().auth.resetPasswordForEmail(email)
    const { code } = (error ?? {}) as Partial<Pick<AuthError, 'code'>>
    if (!error || code === 'over_email_send_rate_limit') return { ok: true }
    return { ok: false, error: authErrorKey(error) }
  } catch (error) {
    return { ok: false, error: authErrorKey(error) }
  }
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

/**
 * Leaves the app for Google; Google sends the rider back to the Sign in screen. From the Android
 * app it opens in the phone's own browser (Google allows no other), and the app's own address
 * brings the rider back.
 */
export function signInWithGoogle(): Promise<AuthResult> {
  return run(async () =>
    supabase().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: inNativeApp() ? await nativeAddress('sign-in') : appUrl('sign-in') },
    }),
  )
}

/** At most this long: signing out matters more than telling the server which phone it was. */
const FORGET_PHONE_MS = 2000

/** This phone's row goes with the session, so nobody counts on a phone that hears nothing. */
async function forgetThisPhone() {
  if (!navigator.onLine) return
  const endpoint = (await currentSubscription())?.endpoint
  if (endpoint) await supabase().rpc('remove_push_subscription', { endpoint })
}

/**
 * 'local' signs out this device, even offline (the session is removed before the server is
 * told). 'global' also ends every other session, which needs the network, and first forgets every
 * phone of the rider's, so a lost one gets no more notifications. (This phone's own subscription
 * ends in AuthProvider, however the session ended.)
 */
export async function signOut(scope: SignOutScope): Promise<AuthResult> {
  if (scope === 'global') {
    try {
      await supabase().rpc('remove_push_subscription', {})
    } catch {
      // Signing out matters more, and needs the same network.
    }
  } else {
    await Promise.race([
      forgetThisPhone().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, FORGET_PHONE_MS)),
    ])
  }
  return run(() => supabase().auth.signOut({ scope }))
}

/**
 * Saves the rider's language on the account (user metadata, merged with what is there), so
 * later emails (sign-in codes, password resets) come in it.
 */
export function saveAccountLanguage(code: string): Promise<AuthResult> {
  return run(() => supabase().auth.updateUser({ data: { language: code } }))
}

/** The parts of a Supabase user the app reads. */
interface SessionUser {
  id: string
  email?: string
  user_metadata?: Record<string, unknown>
  app_metadata?: Record<string, unknown>
}

function toAuthUser({ id, email, user_metadata, app_metadata }: SessionUser): AuthUser {
  const language = user_metadata?.language
  const providers = app_metadata?.providers
  return {
    id,
    email: email ?? null,
    ...(typeof language === 'string' ? { language } : {}),
    ...(Array.isArray(providers)
      ? { providers: providers.filter((p): p is string => typeof p === 'string') }
      : {}),
  }
}

/** The session the library keeps on this phone: whose it is, and whether its token has run out. */
function keptSession(): { user: SessionUser; expired: boolean } | null {
  try {
    const kept = JSON.parse(localStorage.getItem(sessionStorageKey()) ?? 'null') as {
      user?: SessionUser
      expires_at?: number
      refresh_token?: string
    } | null
    if (!kept?.user?.id || !kept.refresh_token) return null
    return { user: kept.user, expired: (kept.expires_at ?? 0) * 1000 <= Date.now() }
  } catch {
    return null
  }
}

/**
 * Calls the listener with the signed-in rider (or null) now and after every change.
 *
 * A token lasts an hour. Opened later without a network, the library can't renew it: it tries for
 * half a minute and then reports no session, though it keeps the session on the phone and goes on
 * trying. The rider is still signed in then, and needs SOS: they are told apart here by the kept
 * session, at once. A session the server has ended is removed from the phone, so that signs out.
 */
export function onAuthChange(listener: (user: AuthUser | null) => void): () => void {
  const kept = keptSession()
  if (kept?.expired) listener(toAuthUser(kept.user))

  const { data } = supabase().auth.onAuthStateChange((event, session) => {
    const user = session?.user ?? (event === 'INITIAL_SESSION' ? keptSession()?.user : null)
    listener(user ? toAuthUser(user) : null)
  })
  return () => data.subscription.unsubscribe()
}
