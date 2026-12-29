import { useCallback, useEffect, useState } from 'react'
import type { KinErrorKey } from '../../lib/api/kin'
import { myKinRequests, type MyKinRequests } from '../../lib/api/kinRequests'
import { useLastReady } from '../../lib/kept/useKept'
import { nextAnswer, type Answered } from '../live/answered'
import { useKinVersion } from '../live/liveContext'

export type KinRequestsState =
  | { status: 'loading' }
  | { status: 'ready'; requests: MyKinRequests }
  | { status: 'error'; error: KinErrorKey }

/**
 * Requests waiting for the signed-in rider and their own open ones. Asks again on `reload` and
 * when they change elsewhere (live), keeping the last answer on screen meanwhile.
 */
export function useKinRequests(enabled = true): {
  state: KinRequestsState
  reload: () => void
} {
  const [attempt, setAttempt] = useState(0)
  const live = useKinVersion()
  const [answer, setAnswer] = useState<Answered<KinRequestsState> | null>(null)

  useEffect(() => {
    if (!enabled) return
    let current = true
    void myKinRequests().then((result) => {
      if (!current) return
      const state: KinRequestsState = result.ok
        ? { status: 'ready', requests: result.value }
        : { status: 'error', error: result.error }
      setAnswer((last) => nextAnswer(last, { question: `${attempt}`, state }))
    })
    return () => {
      current = false
    }
  }, [attempt, live, enabled])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const state = answer?.state ?? { status: 'loading' as const }
  return {
    state: useLastReady<KinRequestsState>(enabled ? 'friends:requests' : null, state),
    reload,
  }
}
