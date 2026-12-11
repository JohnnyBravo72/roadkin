/**
 * A shared ride-out link, /roadkin/?ride=<id> (ARCHITECTURE.md, Links that leave the app). At
 * start-up the app opens the ride's page instead (/roadkin/ride/<id>) and keeps the id for this
 * tab, so that after Sign in (Google's redirect returns to the same tab) the rider is taken back
 * to the ride. The id is no secret: only `everyone` rides have a link, and ids are random UUIDs.
 * sessionStorage: it ends with the tab and never syncs anywhere.
 */
export const PENDING_RIDE_STORAGE_KEY = 'roadkin.pendingRide'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** A ride id as links carry it, or null for anything else. */
export function rideIdFrom(value: string | null | undefined): string | null {
  const id = (value ?? '').trim().toLowerCase()
  return UUID.test(id) ? id : null
}

/** The link that Share sends: the app's root with the ride's id, which GitHub Pages answers with 200. */
export function rideLink(rideId: string, root: string): string {
  return `${root}?ride=${encodeURIComponent(rideId)}`
}

/** The ride a link opened in this tab, until the rider is signed in and on it. */
export function pendingRideId(): string | null {
  try {
    return sessionStorage.getItem(PENDING_RIDE_STORAGE_KEY)
  } catch {
    return null
  }
}

export function clearPendingRideId(): void {
  try {
    sessionStorage.removeItem(PENDING_RIDE_STORAGE_KEY)
  } catch {
    // Storage unavailable (private mode): nothing was kept.
  }
}

/**
 * Runs once at start-up, before the router reads the address: a ride link becomes the ride's
 * page, its id is kept for after Sign in, and `ride` leaves the address. Returns whether there
 * was a ride to open. `base` is the app's base path ('/roadkin/' on GitHub Pages).
 */
export function takeRideLinkFromAddress(base: string): boolean {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('ride')) return false
  const id = rideIdFrom(url.searchParams.get('ride'))
  url.searchParams.delete('ride')
  const rest = `${url.search}${url.hash}`
  if (id === null) {
    window.history.replaceState(window.history.state, '', `${url.pathname}${rest}`)
    return false
  }
  try {
    sessionStorage.setItem(PENDING_RIDE_STORAGE_KEY, id)
  } catch {
    // Storage unavailable (private mode): the ride opens now; after Sign in, open the link again.
  }
  const root = base.endsWith('/') ? base : `${base}/`
  window.history.replaceState(window.history.state, '', `${root}ride/${id}${rest}`)
  return true
}
