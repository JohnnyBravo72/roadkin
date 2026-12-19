import { useCallback, useEffect, useState } from 'react'
import {
  groupResetReviews,
  moderationQueue,
  runningSuspensions,
  type GroupResetReview,
  type QueuedReport,
  type RunningSuspension,
} from '../../lib/api/moderation'
import { useInboxVersion } from '../live/liveContext'

/** How long to wait before asking a failed first question again. */
const RETRY_MS = 1500

export type ModerationState =
  | { status: 'loading' }
  | {
      status: 'ready'
      reports: QueuedReport[]
      suspensions: RunningSuspension[]
      /** Group resets whose owner asked for a review (task 9). */
      resets: GroupResetReview[]
    }
  | { status: 'error' }

/**
 * The queue and the running suspensions, asked together. Asks again on `reload` and when the
 * moderator's inbox changes (a new report or a review request brings an entry). A failed question
 * after a good one keeps the last answer.
 */
export function useModeration(): { state: ModerationState; reload: () => void } {
  const live = useInboxVersion()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<ModerationState>({ status: 'loading' })

  useEffect(() => {
    let current = true
    let again: ReturnType<typeof setTimeout> | undefined
    // F13: in CI the first question sometimes fails just after the code (perhaps asked before the
    // session has the second factor). Before saying it didn't work, ask once more a moment later.
    const ask = (tries: number) => {
      void Promise.all([moderationQueue(), runningSuspensions(), groupResetReviews()]).then(
        ([reports, suspensions, resets]) => {
          if (!current) return
          if (reports.ok && suspensions.ok && resets.ok) {
            setState({
              status: 'ready',
              reports: reports.value,
              suspensions: suspensions.value,
              resets: resets.value,
            })
          } else if (tries > 0) {
            again = setTimeout(() => ask(tries - 1), RETRY_MS)
          } else {
            setState((last) => (last.status === 'ready' ? last : { status: 'error' }))
          }
        },
      )
    }
    ask(1)
    return () => {
      current = false
      clearTimeout(again)
    }
  }, [live, attempt])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return { state, reload }
}
