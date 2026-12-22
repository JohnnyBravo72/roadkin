import type { LiveTopic } from '../../lib/api/riderLive'

/** A burst of signals (a block clears a friendship and a request at once) is one read. */
export const SIGNAL_DELAY_MS = 300
/** Back in front: waits this long for the network or the channel to report too. */
export const RETURN_DELAY_MS = 800
/** Back in front with the channel lost: reads when it is back, at the latest after this long. */
export const REJOIN_WAIT_MS = 3000
/** The window is in use again: reads only if the last read is at least this old. */
export const FOCUS_QUIET_MS = 30_000

/**
 * When to read again. Signals sent while the phone was locked or offline are lost, so the app
 * reads everything again when it comes back: to the front, to the network, to its channel. Those
 * often happen together, so they share one timer and end in one read. After a lost channel the
 * read waits for it to be joined again (for up to 3 seconds), so no change falls in between; if
 * the channel takes longer, there is a second read once it is back.
 *
 * Behind another app or offline nothing is read: what is due waits for the way back, so a toast
 * is never shown to a locked phone.
 *
 * A locked or sleeping computer doesn't always tell the page that it was hidden, so there the
 * window getting the focus again counts as coming back too.
 */
export function createLiveSchedule(read: (due: ReadonlySet<LiveTopic>) => void) {
  const due = new Set<LiveTopic>()
  let timer: number | undefined
  let joined = false
  let joinedBefore = false
  /** While coming back: when the read happens at the latest. */
  let deadline: number | null = null
  /** The last read. At the start the screens have just read. */
  let readAt = Date.now()

  const canRead = () => document.visibilityState !== 'hidden' && navigator.onLine

  function flush() {
    deadline = null
    if (due.size === 0 || !canRead()) return
    const topics = new Set(due)
    due.clear()
    readAt = Date.now()
    read(topics)
  }

  /** (Re)starts the one timer. */
  function arm(delay: number) {
    window.clearTimeout(timer)
    const left = deadline === null ? delay : Math.min(delay, Math.max(0, deadline - Date.now()))
    timer = window.setTimeout(flush, left)
  }

  function everything() {
    due.add('kin')
    due.add('ride')
    due.add('inbox')
    due.add('riding')
    due.add('chat')
    due.add('sos')
  }

  /** The app is in front again, or the phone is back online. */
  function back() {
    everything()
    if (!canRead()) return
    deadline ??= Date.now() + REJOIN_WAIT_MS
    arm(joined ? RETURN_DELAY_MS : REJOIN_WAIT_MS)
  }

  return {
    back,
    /** The window has the focus again, perhaps after a lock the page wasn't told about. */
    focused() {
      if (Date.now() - readAt >= FOCUS_QUIET_MS) back()
    },
    signal(topic: LiveTopic) {
      due.add(topic)
      if (canRead()) arm(SIGNAL_DELAY_MS)
    },
    /** Behind another app, or locked. */
    away() {
      window.clearTimeout(timer)
      deadline = null
    },
    joined() {
      joined = true
      // Joined again: a signal may have been missed meanwhile. The first time there is none.
      if (joinedBefore) everything()
      joinedBefore = true
      if (due.size > 0 && canRead()) arm(SIGNAL_DELAY_MS)
    },
    lost() {
      joined = false
      if (deadline !== null) arm(REJOIN_WAIT_MS)
    },
    stop() {
      window.clearTimeout(timer)
      due.clear()
    },
  }
}
