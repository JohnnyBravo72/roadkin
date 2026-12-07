import { kinCodeFromHash } from './kinCode'
import { riderTokenFromHash } from './riderLink'

/**
 * A Friends link opened in this tab waits here until the rider is signed in and has answered it:
 * through the intro, Sign in and Google's redirect (which comes back to the same tab). Either an
 * invite (/roadkin/#kin=<code>) or a rider's personal link or QR (/roadkin/#rider=<token>); the
 * newer one wins. sessionStorage: it ends with the tab and never syncs anywhere.
 */
export const PENDING_KIN_STORAGE_KEY = 'roadkin.pendingKin'
export const PENDING_RIDER_STORAGE_KEY = 'roadkin.pendingRider'

function read(key: string): string | null {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value)
  } catch {
    // Storage unavailable (private mode): the rider can still type the code, or scan the QR.
  }
}

function remove(key: string): void {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // As above.
  }
}

/** The waiting invite's code. */
export const pendingKinCode = () => read(PENDING_KIN_STORAGE_KEY)
export const clearPendingKinCode = () => remove(PENDING_KIN_STORAGE_KEY)

/** The waiting personal link's token. */
export const pendingRiderToken = () => read(PENDING_RIDER_STORAGE_KEY)
export const clearPendingRiderToken = () => remove(PENDING_RIDER_STORAGE_KEY)

// The links and sign-in states the rider was already sent to Home › Friends for.
const sentFor = new Set<string>()

/**
 * Whether to send the rider to Home › Friends now: once per link and sign-in state (`key`), so
 * the rest of the app stays usable while it waits.
 */
export function firstKinRedirect(key: string): boolean {
  if (sentFor.has(key)) return false
  sentFor.add(key)
  return true
}

/** Forgets where the rider was sent (a link opened anew, and tests). */
export function resetKinRedirects(): void {
  sentFor.clear()
}

/** Keeps the Friends link in an address's fragment, if there is one. Returns whether there was. */
export function keepKinLink(hash: string): boolean {
  const token = riderTokenFromHash(hash)
  const code = kinCodeFromHash(hash)
  if (token !== null) {
    write(PENDING_RIDER_STORAGE_KEY, token)
    clearPendingKinCode()
  } else if (code !== null) {
    write(PENDING_KIN_STORAGE_KEY, code)
    clearPendingRiderToken()
  }
  return token !== null || code !== null
}

/**
 * Runs once at start-up, before the router and supabase-js read the address: keeps an opened
 * Friends link and removes it from the address, so it isn't left in history, a bookmark or a
 * screenshot. Returns whether there was one.
 */
export function takeKinLinkFromAddress(): boolean {
  if (!keepKinLink(window.location.hash)) return false
  const url = new URL(window.location.href)
  window.history.replaceState(window.history.state, '', url.pathname + url.search)
  return true
}
