import type { Goals, RideDay } from '../../lib/api/goals'

/** The rings and the calendar worked out from the days ridden (RK-227, RK-228; D47). Pure. */

export const SPANS = ['day', 'week', 'month', 'year'] as const
export type Span = (typeof SPANS)[number]
/** The year RoadKin began: nothing was recorded before. */
export const FIRST_YEAR = 2026

export const dayKey = (at: Date): string =>
  `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`

/** The first and last day of the span `back` spans ago (0: the one with today). Weeks start on Monday. */
export function spanOf(span: Span, today: Date, back = 0): { from: Date; to: Date } {
  const [y, m, d] = [today.getFullYear(), today.getMonth(), today.getDate()]
  if (span === 'day') return { from: new Date(y, m, d - back), to: new Date(y, m, d - back) }
  if (span === 'month') return { from: new Date(y, m - back, 1), to: new Date(y, m - back + 1, 0) }
  if (span === 'year') return { from: new Date(y - back, 0, 1), to: new Date(y - back, 11, 31) }
  const monday = d - ((today.getDay() + 6) % 7) - back * 7
  return { from: new Date(y, m, monday), to: new Date(y, m, monday + 6) }
}

export function ridden(days: readonly RideDay[], from: Date, to: Date) {
  const [first, last] = [dayKey(from), dayKey(to)]
  const inside = days.filter((ride) => ride.day >= first && ride.day <= last)
  return {
    metres: inside.reduce((total, ride) => total + ride.metres, 0),
    days: inside.length,
  }
}

/**
 * What the rings aim for in this span. The rider sets the week's goals; a month and a year have as
 * much of them as they have weeks, to the nearest 10 km. The day has km only, if turned on.
 */
export function goalFor(
  span: Span,
  goals: Goals,
  from: Date,
  to: Date,
): { km: number | null; days: number | null } {
  if (span === 'day') return { km: goals.dayKm, days: null }
  if (span === 'week') return { km: goals.weekKm, days: goals.weekDays }
  const length = Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1
  const weeks = length / 7
  return {
    km: goals.weekKm === null ? null : Math.max(1, Math.round((goals.weekKm * weeks) / 10) * 10),
    days: goals.weekDays === null ? null : Math.min(length, Math.round(goals.weekDays * weeks)),
  }
}

/** How full a ring is, 0 to 1: a full one simply stays full. */
export const part = (done: number, goal: number): number =>
  Math.min(1, Math.max(0, goal > 0 ? done / goal : 0))

/** The calendar's shade for a day: 0 without a ride, then four steps by km. */
export function shade(metres: number): 0 | 1 | 2 | 3 | 4 {
  if (metres <= 0) return 0
  const km = metres / 1000
  return km < 50 ? 1 : km < 100 ? 2 : km < 200 ? 3 : 4
}

/** A month's squares: how many empty ones come before the 1st (Monday first), and its days. */
export function monthDays(year: number, month: number): { before: number; days: string[] } {
  const first = new Date(year, month, 1)
  const count = new Date(year, month + 1, 0).getDate()
  return {
    before: (first.getDay() + 6) % 7,
    days: Array.from({ length: count }, (_, i) => dayKey(new Date(year, month, i + 1))),
  }
}
