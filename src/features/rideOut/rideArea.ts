import type { RoundedPosition } from '../../lib/api/rideOuts'
import type { LngLat } from '../map/mapStyle'

/**
 * Where "Ride-outs near you" looks (D68): the phone's position or a point picked on the map,
 * rounded to 0.01° (about 1.1 km north–south, 0.6 km east–west in Latvia) before anything uses
 * it. The phone's position stays in memory for this screen only. A picked area is kept on this
 * phone, with the rider's id, so the feed opens on it next time; signing out removes it.
 */
export const RIDE_AREA_STORAGE_KEY = 'roadkin.rideArea'

/** A position rounded to about 1 km: all the feed ever sends. */
export function roundPosition([lng, lat]: LngLat): RoundedPosition {
  return { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100 }
}

interface Stored {
  rider: string
  lat: number
  lng: number
}

const inRange = (value: unknown, limit: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit

/** The area this rider picked on this phone, if any. */
export function savedRideArea(riderId: string): RoundedPosition | null {
  try {
    const raw = localStorage.getItem(RIDE_AREA_STORAGE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<Stored>
    if (value.rider !== riderId || !inRange(value.lat, 90) || !inRange(value.lng, 180)) return null
    return roundPosition([value.lng, value.lat])
  } catch {
    return null
  }
}

/** Keeps a picked area (rounded) for this rider on this phone. */
export function saveRideArea(riderId: string, point: LngLat): RoundedPosition {
  const area = roundPosition(point)
  try {
    localStorage.setItem(
      RIDE_AREA_STORAGE_KEY,
      JSON.stringify({ rider: riderId, lat: area.lat, lng: area.lng } satisfies Stored),
    )
  } catch {
    // Storage unavailable (private mode): the area holds for this visit only.
  }
  return area
}

/** The rider chose their location instead, or signed out: no area stays on the phone. */
export function forgetRideArea(): void {
  try {
    localStorage.removeItem(RIDE_AREA_STORAGE_KEY)
  } catch {
    // As above.
  }
}
