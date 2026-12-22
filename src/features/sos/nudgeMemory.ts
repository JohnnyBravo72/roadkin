/**
 * The nudge to pick who gets the rider's SOS (M6 task 6, asked for by the project owner on 22 Dec
 * 2026): once dismissed, it stays away for 30 days. Kept on this phone only.
 */
export const SOS_NUDGE_KEY = 'roadkin.sosNudgeAt'
export const SOS_NUDGE_WAIT_MS = 30 * 24 * 60 * 60 * 1000

/** Whether "Not now" was tapped within the last 30 days. */
export function nudgeDismissed(now = Date.now()): boolean {
  try {
    const at = Number(localStorage.getItem(SOS_NUDGE_KEY))
    return Number.isFinite(at) && at > 0 && now - at < SOS_NUDGE_WAIT_MS
  } catch {
    return false
  }
}

export function dismissNudge(now = Date.now()): void {
  try {
    localStorage.setItem(SOS_NUDGE_KEY, String(now))
  } catch {
    // Private browsing without storage: it comes back next time, which is fine.
  }
}
