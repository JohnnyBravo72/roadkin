import { useCallback, useEffect, useState } from 'react'
import {
  groupResetReviews,
  messageRemovalReviews,
  moderationQueue,
  runningSuspensions,
  type GroupResetReview,
  type MessageRemovalReview,
  type QueuedReport,
  type RunningSuspension,
} from '../../lib/api/moderation'
import { useInboxVersion } from '../live/liveContext'

export type ModerationState =
  | { status: 'loading' }
  | {
      status: 'ready'
      reports: QueuedReport[]
      suspensions: RunningSuspension[]
      /** Group resets whose owner asked for a review (task 9). */
      resets: GroupResetReview[]
      /** Deleted messages whose writer asked for a review (task 12, part 3). */
      removals: MessageRemovalReview[]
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
    void Promise.all([
      moderationQueue(),
      runningSuspensions(),
      groupResetReviews(),
      messageRemovalReviews(),
    ]).then(([reports, suspensions, resets, removals]) => {
      if (!current) return
      if (reports.ok && suspensions.ok && resets.ok && removals.ok) {
        setState({
          status: 'ready',
          reports: reports.value,
          suspensions: suspensions.value,
          resets: resets.value,
          removals: removals.value,
        })
      } else {
        setState((last) => (last.status === 'ready' ? last : { status: 'error' }))
      }
    })
    return () => {
      current = false
    }
  }, [live, attempt])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return { state, reload }
}
