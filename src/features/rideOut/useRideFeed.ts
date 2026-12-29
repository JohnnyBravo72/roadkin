import { useCallback, useEffect, useState } from 'react'
import { nearbyRideOuts, type RoundedPosition } from '../../lib/api/rideOuts'
import { useLastReady } from '../../lib/kept/useKept'
import { nextAnswer, type Answered } from '../live/answered'
import { useRideVersion } from '../live/liveContext'
import type { LngLat } from '../map/mapStyle'
import type { PositionProblem } from '../map/usePhonePosition'
import { forgetRideArea, roundPosition, saveRideArea, savedRideArea } from './rideArea'
import type { LoadedRides } from './useRideOuts'

/** Where the feed looks from: not chosen yet, being found, or a rounded position. */
export type FeedWhere =
  | { status: 'ask' }
  | { status: 'locating' }
  | { status: 'set'; source: 'phone' | 'area'; at: RoundedPosition }

const POSITION_OPTIONS: PositionOptions = { maximumAge: 300_000, timeout: 15_000 }

function fromPosition(position: GeolocationPosition): FeedWhere {
  return {
    status: 'set',
    source: 'phone',
    at: roundPosition([position.coords.longitude, position.coords.latitude]),
  }
}

/**
 * "Ride-outs near you" (RK-146, D68). Looks from the area the rider picked on this phone, else
 * from the phone's position when location is already allowed, else waits for the rider to choose
 * (Use my location, or Pick an area on the map). Either way the position is rounded to about
 * 1 km first, and only the rounded one is sent; the phone's own position is never kept.
 */
export function useRideFeed(riderId: string) {
  const [where, setWhere] = useState<FeedWhere>(() => {
    const area = savedRideArea(riderId)
    return area ? { status: 'set', source: 'area', at: area } : { status: 'ask' }
  })
  const [problem, setProblem] = useState<PositionProblem | null>(null)
  const [attempt, setAttempt] = useState(0)
  const live = useRideVersion()
  const [answer, setAnswer] = useState<Answered<LoadedRides> | null>(null)

  // No area picked: with location already allowed, look from the phone without asking; with it
  // refused, say so next to the map choice.
  const asking = where.status === 'ask'
  useEffect(() => {
    if (!asking || !('geolocation' in navigator) || !navigator.permissions) return
    let current = true
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((permission) => {
        if (!current) return
        if (permission.state === 'denied') {
          setProblem('denied')
          return
        }
        if (permission.state !== 'granted') return
        setWhere({ status: 'locating' })
        navigator.geolocation.getCurrentPosition(
          (position) => {
            if (current) setWhere(fromPosition(position))
          },
          () => {
            if (current) setWhere({ status: 'ask' })
          },
          POSITION_OPTIONS,
        )
      })
      .catch(() => {})
    return () => {
      current = false
    }
    // Once, when the screen opens: later the rider chooses.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const locateMe = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setProblem('unavailable')
      return
    }
    setProblem(null)
    setWhere({ status: 'locating' })
    navigator.geolocation.getCurrentPosition(
      (position) => {
        // From now on the feed follows the phone: the picked area goes.
        forgetRideArea()
        setWhere(fromPosition(position))
      },
      (error) => {
        setProblem(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable')
        const area = savedRideArea(riderId)
        setWhere(area ? { status: 'set', source: 'area', at: area } : { status: 'ask' })
      },
      POSITION_OPTIONS,
    )
  }, [riderId])

  const pickArea = useCallback(
    (point: LngLat) => {
      setProblem(null)
      setWhere({ status: 'set', source: 'area', at: saveRideArea(riderId, point) })
    },
    [riderId],
  )

  const lat = where.status === 'set' ? where.at.lat : null
  const lng = where.status === 'set' ? where.at.lng : null
  const request = lat !== null && lng !== null ? `${lat},${lng}#${attempt}` : null

  useEffect(() => {
    if (request === null || lat === null || lng === null) return
    let current = true
    void nearbyRideOuts({ lat, lng }).then((result) => {
      if (!current) return
      const state: LoadedRides = result.ok
        ? { status: 'ready', value: result.value }
        : { status: 'error', error: result.error }
      setAnswer((last) => nextAnswer(last, { question: request, state }))
    })
    return () => {
      current = false
    }
    // Read again, from the same place, after a live change on the rider's own rides.
  }, [request, lat, lng, live])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const rides: LoadedRides =
    answer !== null && answer.question === request ? answer.state : { status: 'loading' }

  // For the same place only: another area shows its own rides.
  const place = lat !== null && lng !== null ? `ride-feed:${riderId}:${lat},${lng}` : null
  return { where, problem, rides: useLastReady(place, rides), locateMe, pickArea, reload }
}
