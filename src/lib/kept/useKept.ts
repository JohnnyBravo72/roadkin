import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { keptRider, onKept, peekKept, putKept, type KeptScope } from './kept'

type Answer<T, E> = { ok: true; value: T } | { ok: false; error: E }

// Two questions for the same thing may be answered out of order: the later one counts.
let asked = 0
const answered = new Map<string, number>()

/**
 * What `load` answers, kept: shown at once when it was loaded before, then asked again each time
 * the screen opens (and when `again` changes), and changed on screen only if it really changed.
 * `error` only while there is nothing to show. A null key asks nothing.
 */
export function useKept<T, E = unknown>(
  key: string | null,
  scope: KeptScope | ((value: T) => KeptScope),
  load: () => Promise<Answer<T, E>>,
  again: unknown = null,
): { value: T | undefined; error: E | null; retry: () => void } {
  const value = useSyncExternalStore(onKept, () => (key === null ? undefined : peekKept<T>(key)))
  // Public things are the same for every rider; anything else is asked again for the next one.
  const rider = useSyncExternalStore(onKept, () => (scope === 'public' ? 0 : keptRider()))
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState<{ key: string; attempt: number; error: E } | null>(null)

  useEffect(() => {
    if (key === null) return
    let current = true
    const turn = ++asked
    void load().then((result) => {
      // Kept also when the rider has left the screen: it is there when they come back.
      const theirs = scope === 'public' || rider === keptRider()
      if (result.ok && theirs && turn > (answered.get(key) ?? 0)) {
        answered.set(key, turn)
        const where = typeof scope === 'function' ? scope(result.value) : scope
        putKept(key, where, result.value)
      }
      if (current) setFailed(result.ok ? null : { key, attempt, error: result.error })
    })
    return () => {
      current = false
    }
    // `load` and `scope` are new on every render; the key says what is asked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt, again, rider])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const error =
    value === undefined && failed && failed.key === key && failed.attempt === attempt
      ? failed.error
      : null
  return { value, error, retry }
}

/**
 * For a hook with its own way of asking: while it loads, the last answer of this visit instead of
 * its loading state (or its error, with no network), so going back to a tab shows it at once. In
 * memory only, gone at sign-out.
 */
export function useLastReady<S extends { status: string }>(key: string | null, state: S): S {
  const ready = state.status === 'ready'
  useEffect(() => {
    if (key !== null && ready) putKept(key, 'visit', state)
  }, [key, ready, state])
  if (key === null || ready) return state
  return peekKept<S>(key) ?? state
}
