import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'

/**
 * Riding mode (RK-123, RK-248, D63; supabase/migrations/*_riding_mode.sql). The server starts it
 * for ride-outs, ends it and holds the notifications back, also with the app closed. The app only
 * asks about its own rider: nobody can tell that someone else is riding (D44).
 */
export interface Riding {
  since: string
  until: string
  /** The ride-out that started it, if one did. */
  rideId: string | null
  destination: string | null
}

/** Riding mode now, or null when it is off. */
export async function myRiding(): Promise<KinApiResult<Riding | null>> {
  const result = await call(() => supabase().rpc('my_riding'))
  if (!result.ok) return result
  const row = result.value?.[0]
  return {
    ok: true,
    value: row
      ? {
          since: row.started_at,
          until: row.ends_at,
          // The generated types don't know that these can be null.
          rideId: (row.ride_out_id as string | null) ?? null,
          destination: (row.destination_name as string | null) ?? null,
        }
      : null,
  }
}

export async function startRiding(): Promise<boolean> {
  return (await call(() => supabase().rpc('start_riding'))).ok
}

export async function endRiding(): Promise<boolean> {
  return (await call(() => supabase().rpc('end_riding'))).ok
}

/** The phone's time zone: riding mode ends at midnight there. */
export async function saveTimeZone(riderId: string, timeZone: string): Promise<boolean> {
  return (
    await call(() =>
      supabase().from('notification_prefs').upsert({ rider_id: riderId, time_zone: timeZone }),
    )
  ).ok
}
