import { useCallback, useEffect, useState } from 'react'
import { myInbox, unreadInbox, type InboxEntry } from '../../lib/api/inbox'
import type { KinErrorKey } from '../../lib/api/kin'
import { peekKept, putKept } from '../../lib/kept/kept'
import { useLastReady } from '../../lib/kept/useKept'
import { nextAnswer, type Answered } from '../live/answered'
import { useInboxVersion } from '../live/liveContext'

export type InboxState =
  | { status: 'loading' }
  | { status: 'ready'; entries: InboxEntry[] }
  | { status: 'error'; error: KinErrorKey }

/** The rider's inbox. Asks again on `reload` and when it changes (live), keeping the last answer. */
export function useInbox(): { state: InboxState; reload: () => void } {
  const [attempt, setAttempt] = useState(0)
  const live = useInboxVersion()
  const [answer, setAnswer] = useState<Answered<InboxState> | null>(null)

  useEffect(() => {
    let current = true
    void myInbox().then((result) => {
      if (!current) return
      const state: InboxState = result.ok
        ? { status: 'ready', entries: result.value }
        : { status: 'error', error: result.error }
      setAnswer((last) => nextAnswer(last, { question: `${attempt}`, state }))
    })
    return () => {
      current = false
    }
  }, [attempt, live])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return {
    state: useLastReady<InboxState>('inbox', answer?.state ?? { status: 'loading' }),
    reload,
  }
}

/** The number on the bell: 0 until it is known. A failed question keeps the last number. */
export function useUnreadInbox(): number {
  const live = useInboxVersion()
  const [unread, setUnread] = useState(() => peekKept<number>('inbox:unread') ?? 0)

  useEffect(() => {
    let current = true
    void unreadInbox().then((count) => {
      if (!current || count === null) return
      putKept('inbox:unread', 'visit', count)
      setUnread(count)
    })
    return () => {
      current = false
    }
  }, [live])

  return unread
}
