import { useCallback, useEffect, useState } from 'react'
import type { LngLat } from './mapStyle'

export type PositionProblem = 'denied' | 'unavailable'

/**
 * The phone's own position, for this screen only: never stored, never sent. Read without
 * asking when the rider has already allowed location; otherwise only when they tap
 * "Show where I am" (`locate`).
 */
export function usePhonePosition() {
  const [phone, setPhone] = useState<LngLat | null>(null)
  const [problem, setProblem] = useState<PositionProblem | null>(null)

  useEffect(() => {
    let cancelled = false
    if (!('geolocation' in navigator) || !navigator.permissions) return
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((status) => {
        if (cancelled || status.state !== 'granted') return
        navigator.geolocation.getCurrentPosition(
          (p) => {
            if (!cancelled) setPhone([p.coords.longitude, p.coords.latitude])
          },
          () => {},
          { maximumAge: 300_000, timeout: 15_000 },
        )
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const locate = useCallback(
    () =>
      new Promise<LngLat | null>((resolve) => {
        if (!('geolocation' in navigator)) {
          setProblem('unavailable')
          resolve(null)
          return
        }
        navigator.geolocation.getCurrentPosition(
          (p) => {
            const at: LngLat = [p.coords.longitude, p.coords.latitude]
            setPhone(at)
            setProblem(null)
            resolve(at)
          },
          (error) => {
            setProblem(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable')
            resolve(null)
          },
          { maximumAge: 60_000, timeout: 15_000 },
        )
      }),
    [],
  )

  return { phone, problem, locate }
}
