import { useEffect, useState } from 'react'
import { rideDays, type RideDay } from '../../lib/api/goals'

export type Days = { status: 'loading' | 'failed' } | { status: 'ready'; days: RideDay[] }

/** The days ridden in these calendar years, each year loaded once per visit. */
export function useRideDays(years: readonly number[]): { state: Days; retry: () => void } {
  const [loaded, setLoaded] = useState<Record<number, RideDay[]>>({})
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const missing = years.filter((year) => !loaded[year]).join()

  useEffect(() => {
    if (!missing) return
    let current = true
    for (const year of missing.split(',').map(Number)) {
      void rideDays(year).then((result) => {
        if (!current) return
        if (result.ok) setLoaded((last) => ({ ...last, [year]: result.value }))
        else setFailed(true)
      })
    }
    return () => {
      current = false
    }
  }, [missing, attempt])

  return {
    state: !missing
      ? { status: 'ready', days: years.flatMap((year) => loaded[year]) }
      : { status: failed ? 'failed' : 'loading' },
    retry: () => {
      setFailed(false)
      setAttempt((n) => n + 1)
    },
  }
}
