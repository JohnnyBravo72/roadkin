import { useCallback, useEffect, useState } from 'react'
import type { KinErrorKey } from '../../lib/api/kin'
import { myRiderLink } from '../../lib/api/kinRequests'

export type MyRiderLinkState =
  | { status: 'loading' }
  | { status: 'ready'; token: string }
  | { status: 'error'; error: KinErrorKey }

/** The token behind the signed-in rider's own link and QR; `setToken` after a reset. */
export function useMyRiderLink() {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<MyRiderLinkState>({ status: 'loading' })

  useEffect(() => {
    let current = true
    void myRiderLink().then((result) => {
      if (!current) return
      setState(
        result.ok
          ? { status: 'ready', token: result.value }
          : { status: 'error', error: result.error },
      )
    })
    return () => {
      current = false
    }
  }, [attempt])

  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])
  const setToken = useCallback((token: string) => setState({ status: 'ready', token }), [])
  return { state, retry, setToken }
}
