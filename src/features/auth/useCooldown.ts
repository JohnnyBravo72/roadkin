import { useEffect, useState } from 'react'

/** Supabase lets an address ask for a new email once a minute. */
export const RESEND_SECONDS = 60

/**
 * Seconds left before another code may be requested; start() begins a new wait (by default
 * `seconds`, or what Supabase says is left). A code was just sent when the form appears, so the
 * first wait starts at once: `firstWait` seconds (0 for none).
 */
export function useCooldown(seconds = RESEND_SECONDS, firstWait = seconds) {
  const [until, setUntil] = useState(() => Date.now() + firstWait * 1000)
  const [now, setNow] = useState(() => Date.now())
  const remaining = Math.max(0, Math.ceil((until - now) / 1000))

  useEffect(() => {
    if (remaining <= 0) return
    const timer = window.setTimeout(() => setNow(Date.now()), 1000)
    return () => window.clearTimeout(timer)
  }, [remaining, now])

  function start(wait = seconds) {
    const at = Date.now()
    setNow(at)
    setUntil(at + wait * 1000)
  }

  return { remaining, start }
}
