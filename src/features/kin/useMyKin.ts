import { useCallback, useEffect, useState } from 'react'
import { listMyKin, type Kin, type KinErrorKey } from '../../lib/api/kin'
import { useKinVersion } from './kinLiveContext'

export type MyKinState =
  { status: 'loading' } | { status: 'ready'; kin: Kin[] } | { status: 'error'; error: KinErrorKey }

/**
 * The signed-in rider's Kin. `reload` asks again (after accepting, removing or an error) and
 * keeps showing the last list until the answer arrives; so does a change elsewhere (live).
 */
export function useMyKin(): { state: MyKinState; reload: () => void } {
  const [attempt, setAttempt] = useState(0)
  const live = useKinVersion()
  const [state, setState] = useState<MyKinState>({ status: 'loading' })

  useEffect(() => {
    let current = true
    void listMyKin().then((result) => {
      if (!current) return
      setState(
        result.ok
          ? { status: 'ready', kin: result.value }
          : { status: 'error', error: result.error },
      )
    })
    return () => {
      current = false
    }
  }, [attempt, live])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return { state, reload }
}
