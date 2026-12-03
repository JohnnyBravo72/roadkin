import { paths } from '../../app/paths'

/**
 * When a Google sign-in can't finish, Supabase Auth sends the browser back with its error in the
 * address: ?error=…&error_code=…&error_description=… and the same again after #. If it can't tell
 * where the attempt started, it sends it to the Site URL (Home). That happens when Back reaches
 * Google's page again after signing in and its one-time state is sent a second time
 * (bad_oauth_state, "OAuth state not found or expired").
 */

/** What the Sign in screen explains: an expired or reused attempt, or any other failure. */
export type GoogleReturn = 'expired' | 'failed'

/** The Sign in screen's own marker: /sign-in?google=expired|failed. */
export const GOOGLE_RETURN_PARAM = 'google'

const ERROR_PARAMS = ['error', 'error_code', 'error_description']

/** Supabase's codes for an attempt it can't continue because it expired or was already used. */
const STALE_ATTEMPT_CODES = new Set([
  'bad_oauth_state',
  'flow_state_expired',
  'flow_state_already_used',
  'flow_state_not_found',
])

/** The failed Google return this address reports, if any. */
export function googleReturnFrom(url: URL): GoogleReturn | null {
  const fragment = new URLSearchParams(url.hash.slice(1))
  const reported = (params: URLSearchParams) => ERROR_PARAMS.some((name) => params.has(name))
  if (!reported(url.searchParams) && !reported(fragment)) return null
  const code = url.searchParams.get('error_code') ?? fragment.get('error_code')
  return code !== null && STALE_ATTEMPT_CODES.has(code) ? 'expired' : 'failed'
}

/**
 * The Sign in address that explains a failed Google return (base: the app's base path, ending in
 * a slash), or null when the address reports none. Nothing of Supabase's address is kept.
 */
export function signInAddressFor(href: string, base: string): string | null {
  const kind = googleReturnFrom(new URL(href))
  if (kind === null) return null
  return `${base}${paths.signIn.slice(1)}?${GOOGLE_RETURN_PARAM}=${kind}`
}

/**
 * Runs once at start-up, before the router (and supabase-js) read the address: a failed Google
 * return becomes Sign in with the app's marker, so a reload or a shared link doesn't repeat it.
 * Sign in then explains it, or goes on to Home if the rider is signed in after all.
 */
export function takeAuthRedirectError(): void {
  const next = signInAddressFor(window.location.href, import.meta.env.BASE_URL)
  if (next !== null) window.history.replaceState(null, '', next)
}
