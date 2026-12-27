import type { LngLat } from './mapStyle'

/** A mark on the map; `id` when it is saved already (a quest's checkpoint). */
export interface MapPoint {
  id?: string
  at: LngLat
}

/** The box around some points, south-west then north-east; null without any. */
export function boundsOf(points: LngLat[]): [LngLat, LngLat] | null {
  if (points.length === 0) return null
  const lngs = points.map((point) => point[0])
  const lats = points.map((point) => point[1])
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ]
}

/** The box the database keeps checkpoints and routes in (the Baltics). */
export const inBaltics = ([lng, lat]: LngLat) =>
  lat >= 53.5 && lat <= 60 && lng >= 20 && lng <= 28.5
