import { useEffect, useState, type ReactNode } from 'react'
import { watchKinChanges } from '../../lib/api/kinLive'
import { useAuth } from '../auth/authContext'
import { KinLiveContext } from './kinLiveContext'

/** A burst of changes (a block clears a friendship and a request at once) is one refresh. */
export const KIN_REFRESH_DELAY_MS = 300

/**
 * While a rider is signed in, listens for the database's "your Friends lists changed" signal
 * (src/lib/api/kinLive.ts) and counts it; the Friends lists and the Home badge ask again when
 * the count changes.
 */
export function KinLiveProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  const riderId = status === 'signedIn' ? (user?.id ?? null) : null
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!riderId) return
    let timer: number | undefined
    const stop = watchKinChanges(riderId, () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setVersion((n) => n + 1), KIN_REFRESH_DELAY_MS)
    })
    return () => {
      window.clearTimeout(timer)
      stop()
    }
  }, [riderId])

  return <KinLiveContext.Provider value={version}>{children}</KinLiveContext.Provider>
}
