import type { EndedBy, FinishedRide } from '../../features/recording/rideLog'
import { inNativeApp } from '../nativeApp'
import { supabase } from '../supabase'
import { call, failure } from './kin'

/**
 * Recorded rides (M8, RK-109, RK-172; supabase/migrations/*_rides.sql). The server works out the
 * distance and decides who may record: everyone once an admin has switched it on, until then only
 * admins, and in the Android app the tester list too (D93, D97).
 */

/** Long enough for a slow network on a country road; the recording never waits for an answer. */
const PATIENCE_MS = 20_000
const patience = () => AbortSignal.timeout(PATIENCE_MS)

/** Whether Start ride offers to record; null without an answer. */
export async function recordOpenToMe(): Promise<boolean | null> {
  const result = await call(() =>
    supabase().rpc(inNativeApp() ? 'record_open_in_app' : 'record_open_to_me'),
  )
  return result.ok ? result.value === true : null
}

export async function startRide(
  id: string,
  bikeId: string | null,
  startedAt: number,
): Promise<boolean> {
  return (
    await call(() =>
      supabase()
        .rpc('start_ride', {
          ride: id,
          // The generated types don't know that it can be null.
          bike: bikeId as string,
          started_at: new Date(startedAt).toISOString(),
        })
        .abortSignal(patience()),
    )
  ).ok
}

/** "Still recording", every 5 minutes: no position. `unknown`: the server never got the start. */
export async function stillRecording(id: string): Promise<'heard' | 'unknown' | 'failed'> {
  const result = await call(() =>
    supabase().rpc('still_recording', { ride: id }).abortSignal(patience()),
  )
  if (!result.ok) return 'failed'
  return result.value === true ? 'heard' : 'unknown'
}

/** `later`: no network, or the server is out of reach. `refused`: trying again won't help. */
export type SaveAnswer = { status: 'saved'; distanceM: number } | { status: 'later' | 'refused' }

export async function saveRide(ride: {
  id: string
  bikeId: string | null
  startedAt: number
  endedAt: number
  endedBy: EndedBy
  finished: FinishedRide
}): Promise<SaveAnswer> {
  try {
    const { data, error } = await supabase()
      .rpc('finish_ride', {
        ride: ride.id,
        bike: ride.bikeId as string,
        started_at: new Date(ride.startedAt).toISOString(),
        ended_at: new Date(ride.endedAt).toISOString(),
        segments: ride.finished.segments,
        gaps: ride.finished.gaps,
        moving_s: ride.finished.movingS,
        ended_by: ride.endedBy,
      })
      // A long ride is a few megabytes.
      .abortSignal(AbortSignal.timeout(60_000))
    if (!error) return { status: 'saved', distanceM: data }
    return {
      status:
        failure(error).error === 'network' || !/^ride\./.test(error.message) ? 'later' : 'refused',
    }
  } catch {
    return { status: 'later' }
  }
}

export async function discardRide(id: string): Promise<boolean> {
  return (await call(() => supabase().rpc('discard_ride', { ride: id }))).ok
}
