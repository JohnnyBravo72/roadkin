/**
 * "Continue as guest" is remembered on this device, so the app then opens on Home instead of
 * Sign in. Signing in or out forgets it (after signing out, the app opens on Sign in again).
 */
export const GUEST_STORAGE_KEY = 'roadkin.guest'

export function isGuest(): boolean {
  try {
    return localStorage.getItem(GUEST_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function setGuest(guest: boolean): void {
  try {
    if (guest) localStorage.setItem(GUEST_STORAGE_KEY, '1')
    else localStorage.removeItem(GUEST_STORAGE_KEY)
  } catch {
    // Storage unavailable (private mode): the choice just isn't remembered.
  }
}
