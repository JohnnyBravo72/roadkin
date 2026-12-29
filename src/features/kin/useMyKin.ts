import { useCallback, useEffect, useState } from 'react'
import { listMyKin, type Kin, type KinErrorKey } from '../../lib/api/kin'
import { useLastReady } from '../../lib/kept/useKept'
import { nextAnswer, type Answered } from '../live/answered'
import { useKinVersion } from '../live/liveContext'

export type MyKinState =
  { status: 'loading' } | { status: 'ready'; kin: Kin[] } | { status: 'error'; error: KinErrorKey }

/**
 * The signed-in rider's Kin. `reload` asks again (after accepting, removing or an error) and
 * keeps showing the last list until the answer arrives; so does a change elsewhere (live).
 */
export function useMyKin(): { state: MyKinState; reload: () => void } {
  const [attempt, setAttempt] = useState(0)
  const live = useKinVersion()
  const [answer, setAnswer] = useState<Answered<MyKinState> | null>(null)

  useEffect(() => {
    let current = true
    void listMyKin().then((result) => {
      if (!current) return
      const state: MyKinState = result.ok
        ? { status: 'ready', kin: result.value }
        : { status: 'error', error: result.error }
      setAnswer((last) => nextAnswer(last, { question: `${attempt}`, state }))
    })
    return () => {
      current = false
    }
  }, [attempt, live])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return {
    state: useLastReady<MyKinState>('friends', answer?.state ?? { status: 'loading' }),
    reload,
  }
}
