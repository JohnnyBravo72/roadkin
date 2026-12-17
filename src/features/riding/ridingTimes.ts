/** Riding mode ends after ten hours at the latest (private.riding_until in the database). */
const MAX_MS = 10 * 3_600_000

/**
 * When a ride-out's riding mode will end by itself: at its planned end, at midnight or after ten
 * hours, whichever comes first. As the database works it out, in the phone's own time zone.
 */
export function ridingUntil(departsAt: string, returnsAt: string | null): Date {
  const start = new Date(departsAt)
  const midnight = new Date(start)
  midnight.setHours(24, 0, 0, 0)
  const ends = [start.getTime() + MAX_MS, midnight.getTime()]
  if (returnsAt) ends.push(Date.parse(returnsAt))
  return new Date(Math.min(...ends))
}

/** "1:05": hours and minutes since the start. */
export function ridingFor(since: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(since)) / 60_000))
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
}
