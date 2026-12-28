import type { Reading } from '../map/usePositionWatch'
import { kmBetween } from './distance'

/**
 * Whether the rider is at a stop, as start_checkin decides it (supabase/migrations/
 * *_checkin_gps.sql, D92): a reading accurate to 100 m, whose error, up to 50 m, counts for the
 * rider. Here it only shows them where they stand and when to ask; the server decides.
 */
const WORST_ACCURACY_M = 100
const ALLOWANCE_M = 50

export type StopPlace =
  | { at: 'settling'; accuracy: number | null }
  | { at: 'away' | 'here'; distance: number; accuracy: number }

export function placeAt(
  fix: Pick<Reading, 'lat' | 'lng' | 'accuracy'> | null,
  stop: { lat: number; lng: number; radiusM: number },
): StopPlace {
  if (!fix) return { at: 'settling', accuracy: null }
  const accuracy = Math.ceil(fix.accuracy)
  if (fix.accuracy > WORST_ACCURACY_M) return { at: 'settling', accuracy }
  const distance = Math.round(kmBetween([fix.lng, fix.lat], [stop.lng, stop.lat]) * 1000)
  const here = distance - Math.min(fix.accuracy, ALLOWANCE_M) <= stop.radiusM
  return { at: here ? 'here' : 'away', distance, accuracy }
}
