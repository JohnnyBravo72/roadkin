import { useCallback, useEffect, useState } from 'react'
import {
  publicRideOut,
  rideOut,
  rideOutMembers,
  type RideMember,
  type RideOut,
  type RideOutErrorKey,
} from '../../lib/api/rideOuts'
import { nextAnswer, type Answered } from '../live/answered'
import { useRideVersion } from '../live/liveContext'

export type LoadedRide =
  | { status: 'loading' }
  | { status: 'ready'; ride: RideOut | null; members: RideMember[] }
  | { status: 'error'; error: RideOutErrorKey }

/**
 * One ride's page for a signed-in rider: the ride (null when they can't see it) and the riders
 * they may see. `reload` reads both again, and so does a live change or coming back to the app;
 * meanwhile the last answer stays on screen.
 */
export function useRideOut(rideId: string) {
  const [attempt, setAttempt] = useState(0)
  const live = useRideVersion()
  const [answer, setAnswer] = useState<(Answered<LoadedRide> & { rideId: string }) | null>(null)

  useEffect(() => {
    let current = true
    void Promise.all([rideOut(rideId), rideOutMembers(rideId)]).then(([ride, members]) => {
      if (!current) return
      let state: LoadedRide
      if (!ride.ok) state = { status: 'error', error: ride.error }
      else if (ride.value === null) state = { status: 'ready', ride: null, members: [] }
      else if (!members.ok) state = { status: 'error', error: members.error }
      else state = { status: 'ready', ride: ride.value, members: members.value }
      setAnswer((last) => ({
        ...nextAnswer(last, { question: `${rideId}#${attempt}`, state }),
        rideId,
      }))
    })
    return () => {
      current = false
    }
  }, [rideId, attempt, live])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const state: LoadedRide =
    answer !== null && answer.rideId === rideId ? answer.state : { status: 'loading' }
  return { state, reload }
}

export type LoadedPreview =
  | { status: 'loading' }
  | { status: 'ready'; ride: RideOut | null }
  | { status: 'error'; error: RideOutErrorKey }

/** The link preview for a visitor who isn't signed in (public_ride_out). */
export function usePublicRideOut(rideId: string) {
  const [attempt, setAttempt] = useState(0)
  const request = `${rideId}#${attempt}`
  const [answer, setAnswer] = useState<{ request: string; state: LoadedPreview } | null>(null)

  useEffect(() => {
    let current = true
    void publicRideOut(rideId).then((result) => {
      if (!current) return
      setAnswer({
        request,
        state: result.ok
          ? { status: 'ready', ride: result.value }
          : { status: 'error', error: result.error },
      })
    })
    return () => {
      current = false
    }
  }, [rideId, request])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const state: LoadedPreview =
    answer !== null && answer.request === request ? answer.state : { status: 'loading' }
  return { state, reload }
}
