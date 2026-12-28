import type { EndedBy } from '../../features/recording/rideLog'
import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'

/** The rider's own recorded rides (RK-109, RK-110). RLS gives nobody else's. No speed (RK-150). */
export interface RecordedRide {
  id: string
  startedAt: string
  endedAt: string
  endedBy: EndedBy
  distanceM: number
  movingS: number
  unrecordedS: number
  /** The bike it was ridden on, unless it is gone. */
  bike: { manufacturer: string | null; model: string } | null
  /** When nothing was recorded, in ms; empty once the track is gone. */
  gaps: [from: number, to: number][]
  /** Until when the map is kept; null once it is gone. */
  trackUntil: string | null
}

const COLUMNS =
  'id, started_at, ended_at, ended_by, distance_m, moving_s, unrecorded_s, gaps, track_until, bikes(manufacturer, model)'
export const RIDES_A_PAGE = 30

interface Row {
  id: string
  started_at: string
  ended_at: string
  ended_by: EndedBy
  distance_m: number
  moving_s: number
  unrecorded_s: number
  gaps: [number, number][] | null
  track_until: string | null
  bikes: RecordedRide['bike']
}

const toRide = (row: Row): RecordedRide => ({
  id: row.id,
  startedAt: row.started_at,
  endedAt: row.ended_at,
  endedBy: row.ended_by,
  distanceM: row.distance_m,
  movingS: row.moving_s,
  unrecordedS: row.unrecorded_s,
  bike: row.bikes,
  gaps: (row.gaps ?? []).map(([from, to]) => [from * 1000, to * 1000]),
  trackUntil: row.track_until,
})

/** Newest first, a page at a time: those that started before `before`. */
export async function myRides(before?: string): Promise<KinApiResult<RecordedRide[]>> {
  const result = await call(() => {
    const query = supabase().from('rides').select(COLUMNS).eq('status', 'done')
    return (before ? query.lt('started_at', before) : query)
      .order('started_at', { ascending: false })
      .limit(RIDES_A_PAGE)
  })
  return result.ok
    ? { ok: true, value: ((result.value ?? []) as unknown as Row[]).map(toRide) }
    : result
}

/** These rides, in no order. */
export async function ridesById(ids: string[]): Promise<KinApiResult<RecordedRide[]>> {
  const result = await call(() => supabase().from('rides').select(COLUMNS).in('id', ids))
  return result.ok
    ? { ok: true, value: ((result.value ?? []) as unknown as Row[]).map(toRide) }
    : result
}

/** One ride; null when it isn't the rider's, or is gone. */
export async function myRide(id: string): Promise<KinApiResult<RecordedRide | null>> {
  const result = await call(() =>
    supabase().from('rides').select(COLUMNS).eq('status', 'done').eq('id', id).limit(1),
  )
  if (!result.ok) return result
  const row = (result.value as unknown as Row[] | null)?.[0]
  return { ok: true, value: row ? toRide(row) : null }
}

/** The recorded pieces for the map, with nothing across a gap (D93). */
export async function rideTrack(id: string): Promise<KinApiResult<[number, number][][]>> {
  const result = await call(() => supabase().rpc('ride_track', { ride: id }))
  return result.ok
    ? { ok: true, value: (result.value as unknown as [number, number][][] | null) ?? [] }
    : result
}

/** Metres recorded since each of these moments. */
export async function metresSince(month: Date, season: Date) {
  const result = await call(() =>
    supabase()
      .from('rides')
      .select('started_at, distance_m')
      .eq('status', 'done')
      .gte('started_at', season.toISOString())
      .order('started_at', { ascending: false }),
  )
  if (!result.ok) return result
  const rides = (result.value ?? []) as { started_at: string; distance_m: number }[]
  const sum = (from: Date) =>
    rides
      .filter((ride) => Date.parse(ride.started_at) >= from.getTime())
      .reduce((total, ride) => total + ride.distance_m, 0)
  return {
    ok: true as const,
    value: { month: sum(month), season: sum(season), rides: rides.length },
  }
}
