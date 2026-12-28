import { supabase } from '../supabase'
import { call, failure, type KinErrorKey, type KinApiResult } from './kin'

/** The rider's own goals (RK-227, D47), and the days they rode (RK-228). Nobody else reads them. */
export interface Goals {
  weekKm: number | null
  /** 1 to 7. */
  weekDays: number | null
  /** Only if the rider turned it on. */
  dayKm: number | null
  /** The off-season pause (RK-245), and its last day (YYYY-MM-DD; null: until the rider ends it). */
  paused: boolean
  pausedUntil: string | null
}

export interface RideDay {
  /** YYYY-MM-DD, by the rider's own clock. */
  day: string
  metres: number
  /** The ids of its rides. */
  rides: string[]
}

export async function myGoals(): Promise<KinApiResult<Goals>> {
  const result = await call(() => supabase().rpc('my_goals'))
  if (!result.ok) return result
  const row = result.value?.[0]
  return {
    ok: true,
    value: {
      weekKm: row?.week_km ?? null,
      weekDays: row?.week_days ?? null,
      dayKm: row?.day_km ?? null,
      paused: row?.paused ?? false,
      pausedUntil: row?.paused_until ?? null,
    },
  }
}

export async function saveGoals(
  goals: Goals,
): Promise<{ ok: true } | { ok: false; error: KinErrorKey }> {
  try {
    const { error } = await supabase().rpc('set_my_goals', {
      // The generated types don't know that these can be null.
      week_km: goals.weekKm as number,
      week_days: goals.weekDays as number,
      day_km: goals.dayKm as number,
      paused: goals.paused,
      paused_until: (goals.paused ? goals.pausedUntil : null) as string,
    })
    return error ? failure(error) : { ok: true }
  } catch (error) {
    return failure(error)
  }
}

/** The days of one calendar year with recorded rides. */
export async function rideDays(year: number): Promise<KinApiResult<RideDay[]>> {
  const result = await call(() =>
    supabase().rpc('my_ride_days', { from_on: `${year}-01-01`, to_on: `${year}-12-31` }),
  )
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      day: row.rode_on,
      metres: row.distance_m,
      rides: row.rides,
    })),
  }
}
