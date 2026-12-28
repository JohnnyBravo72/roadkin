import { describe, expect, it } from 'vitest'
import { draftOf, goalsOf, type GoalDraft } from './goalFields'

const TODAY = '2026-12-28'
const EMPTY: GoalDraft = {
  weekKm: '',
  weekDays: null,
  daily: false,
  dayKm: '',
  paused: false,
  pausedUntil: '',
}
const goals = (draft: Partial<GoalDraft>) => goalsOf({ ...EMPTY, ...draft }, TODAY)

describe('Edit goals', () => {
  it('nothing typed is no goals, and what is saved comes back the same', () => {
    const none = { weekKm: null, weekDays: null, dayKm: null, paused: false, pausedUntil: null }
    expect(goals({})).toEqual(none)
    const some = { weekKm: 200, weekDays: 3, dayKm: 40, paused: true, pausedUntil: '2027-04-01' }
    expect(goalsOf(draftOf(some), TODAY)).toEqual(some)
  })

  it('takes whole km inside the limits', () => {
    expect(goals({ weekKm: '1 200' })).toMatchObject({ weekKm: 1200 })
    for (const weekKm of ['0', '2001', '12.5', 'far']) expect(goals({ weekKm })).toBe('weekKm')
    expect(goals({ daily: true })).toBe('dayKm')
    expect(goals({ daily: true, dayKm: '301' })).toBe('dayKm')
    // Turned off, what stands in the field doesn't matter.
    expect(goals({ dayKm: '301' })).toMatchObject({ dayKm: null })
  })

  it('a pause ends today at the earliest and within a year, or has no end', () => {
    expect(goals({ paused: true })).toMatchObject({ paused: true, pausedUntil: null })
    expect(goals({ paused: true, pausedUntil: TODAY })).toMatchObject({ pausedUntil: TODAY })
    expect(goals({ paused: true, pausedUntil: '2026-12-27' })).toBe('until')
    expect(goals({ paused: true, pausedUntil: '2027-12-29' })).toBe('until')
    expect(goals({ pausedUntil: '2020-01-01' })).toMatchObject({ pausedUntil: null })
  })
})
