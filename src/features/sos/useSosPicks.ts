import { useCallback, useEffect, useState } from 'react'
import { mySosPicks, type SosPick } from '../../lib/api/sos'
import type { KinErrorKey } from '../../lib/api/kin'
import { useKinVersion, useSosVersion } from '../live/liveContext'

export type SosPicksState =
  | { status: 'loading' }
  | { status: 'ready'; picks: SosPick[] }
  | { status: 'error'; error: KinErrorKey }

/**
 * The friends the rider picked for their SOS (M6 task 6). Asks again on `reload`, and when a
 * friendship or an SOS changes (a friend who says no brings an inbox entry, a block a kin change).
 * A failed question after a good one keeps the last answer.
 */
export function useSosPicks(enabled = true): { state: SosPicksState; reload: () => void } {
  const kin = useKinVersion()
  const sos = useSosVersion()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<SosPicksState>({ status: 'loading' })

  useEffect(() => {
    if (!enabled) return
    let current = true
    void mySosPicks().then((result) => {
      if (!current) return
      setState((last) =>
        result.ok
          ? { status: 'ready', picks: result.value }
          : last.status === 'ready'
            ? last
            : { status: 'error', error: result.error },
      )
    })
    return () => {
      current = false
    }
  }, [enabled, attempt, kin, sos])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return { state: enabled ? state : { status: 'loading' }, reload }
}

/** Friends picked who haven't said no: the ones an SOS goes to. */
export function activePicks(picks: readonly SosPick[]): SosPick[] {
  return picks.filter((pick) => !pick.optedOut)
}
