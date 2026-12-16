import type { KnownRide } from './rideNews'

/**
 * The rider's rides as this phone last knew them, to tell what changed since (rideNews.ts). Kept
 * on the phone, so a ride cancelled while the app was closed is said at the next start: rides to
 * come only, other riders as ids without names. Kept with the rider's id, so another account on
 * the same phone never sees it; signing out removes it. Each open window has its own copy in
 * memory, so one window's toast doesn't silence another's.
 */
export const KNOWN_RIDES_STORAGE_KEY = 'roadkin.rides'

interface Kept {
  rider: string
  rides: KnownRide[]
}

let kept: Kept | null = null

const isText = (value: unknown): value is string => typeof value === 'string'
const isIds = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText)

function isKnownRide(value: unknown): value is KnownRide {
  const ride = value as Partial<KnownRide> | null
  return (
    typeof ride === 'object' &&
    ride !== null &&
    isText(ride.id) &&
    (ride.standing === 'leader' || ride.standing === 'requested' || ride.standing === 'joined') &&
    isText(ride.destination) &&
    isText(ride.departsAt) &&
    typeof ride.cancelled === 'boolean' &&
    (ride.planChangedAt === null || isText(ride.planChangedAt)) &&
    isIds(ride.asking) &&
    isIds(ride.joined)
  )
}

function stored(): Kept | null {
  try {
    const raw = localStorage.getItem(KNOWN_RIDES_STORAGE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<Kept>
    return isText(value.rider) && Array.isArray(value.rides) && value.rides.every(isKnownRide)
      ? { rider: value.rider, rides: value.rides }
      : null
  } catch {
    return null
  }
}

/** The rider's rides as last known, or null when this phone doesn't know them yet. */
export function knownRides(riderId: string): KnownRide[] | null {
  const last = kept ?? stored()
  return last?.rider === riderId ? last.rides : null
}

export function keepRides(riderId: string, rides: KnownRide[]): void {
  kept = { rider: riderId, rides }
  try {
    localStorage.setItem(KNOWN_RIDES_STORAGE_KEY, JSON.stringify(kept))
  } catch {
    // Storage unavailable (private mode): known for this visit only.
  }
}

/** Signed out: nothing of the rider's rides stays on the phone. */
export function forgetRides(): void {
  kept = null
  try {
    localStorage.removeItem(KNOWN_RIDES_STORAGE_KEY)
  } catch {
    // As above.
  }
}

/** For tests: as after closing the app, only what is stored is left. */
export function restartKnownRidesForTests(): void {
  kept = null
}
