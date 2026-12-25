import type { MyBadge } from '../../lib/api/badges'

/** Today in Riga, as yyyy-mm-dd: a limited edition's days are Riga days. */
export function rigaToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Riga' }).format(now)
}

/** Whether a limited edition is still to come, open now, or over; null for any other badge. */
export function limitedState(
  badge: Pick<MyBadge, 'startsOn' | 'endsOn'>,
  today = rigaToday(),
): 'soon' | 'open' | 'over' | null {
  if (!badge.startsOn || !badge.endsOn) return null
  if (today < badge.startsOn) return 'soon'
  return today > badge.endsOn ? 'over' : 'open'
}
