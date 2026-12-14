import { useCallback, useEffect, useState } from 'react'
import { rideLeaderBikeId, type RideOutErrorKey } from '../../lib/api/rideOuts'

export type LoadedLeaderBike =
  | { status: 'loading' }
  | { status: 'ready'; bikeId: string | null }
  | { status: 'error'; error: RideOutErrorKey }

/** The bike the leader picked for their ride (null: the main bike), for the edit form. */
export function useLeaderBike(rideId: string) {
  const [attempt, setAttempt] = useState(0)
  const request = `${rideId}#${attempt}`
  const [answer, setAnswer] = useState<{ request: string; state: LoadedLeaderBike } | null>(null)

  useEffect(() => {
    let current = true
    void rideLeaderBikeId(rideId).then((result) => {
      if (!current) return
      setAnswer({
        request,
        state: result.ok
          ? { status: 'ready', bikeId: result.value }
          : { status: 'error', error: result.error },
      })
    })
    return () => {
      current = false
    }
  }, [rideId, request])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const state: LoadedLeaderBike =
    answer !== null && answer.request === request ? answer.state : { status: 'loading' }
  return { state, reload }
}
