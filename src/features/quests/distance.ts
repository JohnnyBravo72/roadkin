import type { LngLat } from '../map/mapStyle'

/** Kilometres between two points on the Earth (haversine). */
export function kmBetween([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLng = (lng2 - lng1) * rad
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/**
 * How far a stop is, in metres in steps of 10, under 1 km (D92): on the way there it is what the
 * rider needs. Null from 1 km on, and never 0.
 */
export function nearMetres(km: number): number | null {
  const metres = Math.max(10, Math.round(km * 100) * 10)
  return metres < 1000 ? metres : null
}

/** How far, as the app says it: under 1 km, or whole km (never finer: it's "about"). */
export function roundedKm(km: number): number {
  return km < 1 ? 0 : Math.round(km)
}
