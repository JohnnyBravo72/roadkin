import { useEffect, useState } from 'react'

/** Supabase lets an address ask for a new email once a minute. */
export const RESEND_SECONDS = 60

/**
 * Seconds left before another code may be requested; start() begins a new wait. A code was
 * just sent when the form appears, so by default the wait starts at once.
 */
export function useCooldown(seconds = RESEND_SECONDS, startNow = true) {
  const [until, setUntil] = useState(() => (startNow ? Date.now() + seconds * 1000 : 0))
  const [now, setNow] = useState(() => Date.now())
  const remaining = Math.max(0, Math.ceil((until - now) / 1000))

  useEffect(() => {
    if (remaining <= 0) return
    const timer = window.setTimeout(() => setNow(Date.now()), 1000)
    return () => window.clearTimeout(timer)
  }, [remaining, now])

  function start() {
    const at = Date.now()
    setNow(at)
    setUntil(at + seconds * 1000)
  }

  return { remaining, start }
}
