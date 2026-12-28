import { useCallback, useEffect, useState } from 'react'
import { kmBetween } from '../quests/distance'
import type { PositionProblem } from './usePhonePosition'

/** One reading of the phone's position; `accuracy` in metres, `at` when it came (Date.now()). */
export interface Reading {
  lat: number
  lng: number
  accuracy: number
  at: number
}

/** Readings this close to the newest are compared; older ones are where the rider was before. */
const RECENT_MS = 10_000
/** With no reading for this long the last one no longer counts, and the phone is asked afresh. */
export const QUIET_MS = 60_000

/**
 * The most accurate of the last seconds' readings: one poor reading doesn't undo a good one. An
 * older one counts only while it agrees with the newest, their circles touching; otherwise the
 * rider has moved on since.
 */
export function bestRecent(readings: Reading[]): Reading | null {
  const newest = readings.at(-1)
  if (!newest) return null
  return readings
    .filter(
      (one) =>
        newest.at - one.at <= RECENT_MS &&
        kmBetween([one.lng, one.lat], [newest.lng, newest.lat]) * 1000 <=
          one.accuracy + newest.accuracy,
    )
    .reduce((best, reading) => (reading.accuracy <= best.accuracy ? reading : best))
}

/**
 * The phone's position, followed with high accuracy while `on` and only while the screen is open.
 * The first reading after GPS starts is often hundreds of metres off, so readings keep coming and
 * the best recent one counts. Stays on this phone unless the screen sends it (a check-in does).
 */
export function usePositionWatch(on: boolean) {
  const [fix, setFix] = useState<Reading | null>(null)
  const [problem, setProblem] = useState<PositionProblem | null>(() =>
    'geolocation' in navigator ? null : 'unavailable',
  )
  const [round, setRound] = useState(0)
  const restart = useCallback(() => setRound((n) => n + 1), [])

  useEffect(() => {
    if (!on || !('geolocation' in navigator)) return
    let readings: Reading[] = []
    let quiet = window.setTimeout(restart, QUIET_MS)
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const reading = {
          lat: coords.latitude,
          lng: coords.longitude,
          accuracy: Math.max(1, coords.accuracy),
          at: Date.now(),
        }
        readings = [...readings.filter((one) => reading.at - one.at <= RECENT_MS), reading]
        setFix(bestRecent(readings))
        setProblem(null)
        window.clearTimeout(quiet)
        quiet = window.setTimeout(restart, QUIET_MS)
      },
      (error) => {
        // Without GPS for a moment, the last reading stays until it is too old.
        const denied = error.code === error.PERMISSION_DENIED
        setProblem(denied ? 'denied' : 'unavailable')
        if (denied) setFix(null)
      },
      { enableHighAccuracy: true, maximumAge: 0 },
    )
    return () => {
      navigator.geolocation.clearWatch(watch)
      window.clearTimeout(quiet)
      setFix(null)
    }
  }, [on, round, restart])

  return { fix, problem, restart }
}
