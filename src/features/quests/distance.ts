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

/** How far, as the app says it: under 1 km, or whole km (never finer: it's "about"). */
export function roundedKm(km: number): number {
  return km < 1 ? 0 : Math.round(km)
}
