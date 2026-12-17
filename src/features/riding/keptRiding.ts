import type { Riding } from '../../lib/api/riding'

/**
 * The last answer about riding mode, kept on the phone until it ends, so an app opened on the road
 * without a network still knows. Forgotten on sign-out.
 */
const KEY = 'roadkin.riding'

export function keepRiding(riderId: string, riding: Riding | null): void {
  try {
    if (riding) localStorage.setItem(KEY, JSON.stringify({ riderId, riding }))
    else localStorage.removeItem(KEY)
  } catch {
    // Storage is off: the server is asked anyway.
  }
}

export function keptRiding(riderId: string, now: number): Riding | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as {
      riderId: string
      riding: Riding
    } | null
    if (kept?.riderId !== riderId) return null
    return Date.parse(kept.riding.until) > now ? kept.riding : null
  } catch {
    return null
  }
}

export function forgetRiding(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing kept.
  }
}
