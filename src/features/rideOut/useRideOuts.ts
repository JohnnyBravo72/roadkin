import { useCallback, useEffect, useState } from 'react'
import { myRideOuts, type RideOut, type RideOutErrorKey } from '../../lib/api/rideOuts'
import { useLastReady } from '../../lib/kept/useKept'
import { nextAnswer, type Answered } from '../live/answered'
import { useRideVersion } from '../live/liveContext'

export type LoadedRides =
  | { status: 'loading' }
  | { status: 'ready'; value: RideOut[] }
  | { status: 'error'; error: RideOutErrorKey }

/**
 * The signed-in rider's ride-outs (my_ride_outs): led, asked to join or joined. `reload` asks
 * again; until its answer, the state is loading. After a live change or coming back to the app
 * they are read again too, with the last answer on screen meanwhile.
 */
export function useMyRideOuts(riderId: string) {
  const [attempt, setAttempt] = useState(0)
  const live = useRideVersion()
  const question = `${riderId}#${attempt}`
  const [answer, setAnswer] = useState<Answered<LoadedRides> | null>(null)

  useEffect(() => {
    let current = true
    void myRideOuts().then((result) => {
      if (!current) return
      const state: LoadedRides = result.ok
        ? { status: 'ready', value: result.value }
        : { status: 'error', error: result.error }
      setAnswer((last) => nextAnswer(last, { question, state }))
    })
    return () => {
      current = false
    }
  }, [question, live])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const state: LoadedRides =
    answer?.question === question ? answer.state : { status: 'loading' }
  return { state: useLastReady(`ride-outs:${riderId}`, state), reload }
}

const HOUR = 3_600_000

/**
 * The Ride tab's lists: the rider's ride-outs still to come or under way (until 12 hours after
 * departure, cancelled ones marked), by departure; and "Ride again" (RK-135): rides they led
 * that are over, the latest first, one per destination and meeting place, at most three.
 */
export function splitRideOuts(rides: readonly RideOut[], now: Date) {
  const since = now.getTime() - 12 * HOUR
  const upcoming = rides
    .filter(
      (ride) => ride.myRole === 'leader' || ride.myRole === 'requested' || ride.myRole === 'joined',
    )
    .filter((ride) => Date.parse(ride.departsAt) > since)
    .sort((a, b) => Date.parse(a.departsAt) - Date.parse(b.departsAt))
  const seen = new Set<string>()
  const again = rides
    .filter((ride) => ride.myRole === 'leader' && Date.parse(ride.departsAt) <= since)
    .sort((a, b) => Date.parse(b.departsAt) - Date.parse(a.departsAt))
    .filter((ride) => {
      const key = `${ride.destination}\n${ride.meetingName ?? ''}`.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 3)
  return { upcoming, again }
}
