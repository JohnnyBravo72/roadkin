import { useCallback, useEffect, useState } from 'react'
import type { KinErrorKey } from '../../lib/api/kin'
import { myKinRequests, type MyKinRequests } from '../../lib/api/kinRequests'
import { useKinVersion } from './kinLiveContext'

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
  const [state, setState] = useState<KinRequestsState>({ status: 'loading' })

  useEffect(() => {
    if (!enabled) return
    let current = true
    void myKinRequests().then((result) => {
      if (!current) return
      setState(
        result.ok
          ? { status: 'ready', requests: result.value }
          : { status: 'error', error: result.error },
      )
    })
    return () => {
      current = false
    }
  }, [attempt, live, enabled])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return { state, reload }
}
