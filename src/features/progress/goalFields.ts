import type { Goals } from '../../lib/api/goals'

/** Edit goals: what the rider typed, and the goals it makes (the limits of set_my_goals). */
export interface GoalDraft {
  weekKm: string
  weekDays: number | null
  daily: boolean
  dayKm: string
  paused: boolean
  pausedUntil: string
}

export type GoalError = 'weekKm' | 'dayKm' | 'until'
export const WEEK_KM_MAX = 2000
export const DAY_KM_MAX = 300

export const draftOf = (goals: Goals): GoalDraft => ({
  weekKm: goals.weekKm?.toString() ?? '',
  weekDays: goals.weekDays,
  daily: goals.dayKm !== null,
  dayKm: goals.dayKm?.toString() ?? '',
  paused: goals.paused,
  pausedUntil: goals.pausedUntil ?? '',
})

const whole = (text: string, max: number): number | null => {
  const typed = text.replace(/\s/g, '')
  const value = /^\d{1,5}$/.test(typed) ? Number(typed) : 0
  return value >= 1 && value <= max ? value : null
}

/** An empty week's km is no goal; a daily one that is on needs its km. */
export function goalsOf(draft: GoalDraft, today: string): Goals | GoalError {
  const weekKm = whole(draft.weekKm, WEEK_KM_MAX)
  if (weekKm === null && draft.weekKm.trim()) return 'weekKm'
  const dayKm = draft.daily ? whole(draft.dayKm, DAY_KM_MAX) : null
  if (draft.daily && dayKm === null) return 'dayKm'
  const last = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`
  if (draft.paused && draft.pausedUntil && (draft.pausedUntil < today || draft.pausedUntil > last))
    return 'until'
  return {
    weekKm,
    weekDays: draft.weekDays,
    dayKm,
    paused: draft.paused,
    pausedUntil: draft.paused && draft.pausedUntil ? draft.pausedUntil : null,
  }
}
