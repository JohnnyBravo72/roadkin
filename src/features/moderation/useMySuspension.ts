import { useCallback, useEffect, useState } from 'react'
import { mySuspension, type MySuspension } from '../../lib/api/moderation'
import { useInboxVersion, useLiveNow } from '../live/liveContext'

/**
 * The rider's own suspension, or null. Asks again when the inbox changes (a suspension, a lifted
 * one or a review's answer each bring an entry) and on `reload`. One that ran out is null at once,
 * without waiting for an answer. A failed question keeps the last answer.
 */
export function useMySuspension(riderId: string): {
  suspension: MySuspension | null
  reload: () => void
} {
  const live = useInboxVersion()
  const now = useLiveNow()
  const [attempt, setAttempt] = useState(0)
  const [answer, setAnswer] = useState<{ riderId: string; suspension: MySuspension | null } | null>(
    null,
  )

  useEffect(() => {
    let current = true
    void mySuspension().then((result) => {
      if (current && result.ok) setAnswer({ riderId, suspension: result.value })
    })
    return () => {
      current = false
    }
  }, [riderId, live, attempt])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const suspension = answer?.riderId === riderId ? answer.suspension : null
  const over = suspension?.until != null && Date.parse(suspension.until) <= now
  return { suspension: over ? null : suspension, reload }
}
