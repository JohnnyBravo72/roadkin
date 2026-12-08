import { useCallback, useEffect, useState } from 'react'
import {
  getMyBike,
  listMyBikes,
  type Bike,
  type GarageErrorKey,
  type GarageResult,
} from '../../lib/api/garage'

export type Loaded<T> =
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; error: GarageErrorKey }

function useLoad<T>(key: string, load: () => Promise<GarageResult<T>>) {
  const [attempt, setAttempt] = useState(0)
  const request = `${key}#${attempt}`
  // Each answer is kept with the request it answers, so a reload shows loading until its own.
  const [answer, setAnswer] = useState<{ request: string; state: Loaded<T> } | null>(null)

  useEffect(() => {
    let current = true
    void load().then((result) => {
      if (!current) return
      setAnswer({
        request,
        state: result.ok ? { status: 'ready', value: result.value } : { status: 'error', error: result.error },
      })
    })
    return () => {
      current = false
    }
    // `load` changes with its inputs, which `request` already names.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return { state: answer?.request === request ? answer.state : ({ status: 'loading' } as const), reload }
}

/** The signed-in rider's bikes, the main bike first. */
export function useMyBikes(riderId: string) {
  return useLoad<Bike[]>(`bikes:${riderId}`, () => listMyBikes(riderId))
}

/** One of the signed-in rider's bikes. */
export function useMyBike(riderId: string, bikeId: string) {
  return useLoad<Bike>(`bike:${riderId}:${bikeId}`, () => getMyBike(riderId, bikeId))
}
