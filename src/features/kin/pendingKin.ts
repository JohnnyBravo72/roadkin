import { kinCodeFromHash } from './kinCode'

/**
 * An invite link opened in this tab (/roadkin/#kin=<code>) waits here until the rider is signed
 * in and has answered it: through the intro, Sign in and Google's redirect (which comes back to
 * the same tab). sessionStorage: it ends with the tab and never syncs anywhere.
 */
export const PENDING_KIN_STORAGE_KEY = 'roadkin.pendingKin'

export function pendingKinCode(): string | null {
  try {
    return sessionStorage.getItem(PENDING_KIN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function setPendingKinCode(code: string): void {
  try {
    sessionStorage.setItem(PENDING_KIN_STORAGE_KEY, code)
  } catch {
    // Storage unavailable (private mode): the rider can still type the code.
  }
}

export function clearPendingKinCode(): void {
  try {
    sessionStorage.removeItem(PENDING_KIN_STORAGE_KEY)
  } catch {
    // As above.
  }
}

// The code and sign-in state the rider was last sent to Home › Friends for.
let sentFor: string | null = null

/**
 * Whether to send the rider to Home › Friends now: once per code and sign-in state (`key`), so
 * the rest of the app stays usable while an invite waits.
 */
export function firstKinRedirect(key: string): boolean {
  if (sentFor === key) return false
  sentFor = key
  return true
}

/** For tests: forget where the rider was sent. */
export function resetKinRedirects(): void {
  sentFor = null
}

/**
 * Runs once at start-up, before the router and supabase-js read the address: keeps the code of
 * an invite link and removes it from the address, so it isn't left in history, a bookmark or a
 * screenshot. Returns whether there was one.
 */
export function takeKinLinkFromAddress(): boolean {
  const code = kinCodeFromHash(window.location.hash)
  if (code === null) return false
  setPendingKinCode(code)
  const url = new URL(window.location.href)
  url.hash = ''
  window.history.replaceState(window.history.state, '', url.pathname + url.search)
  return true
}
