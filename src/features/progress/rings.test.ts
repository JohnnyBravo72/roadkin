import { describe, expect, it } from 'vitest'
import type { Goals } from '../../lib/api/goals'
import { dayKey, goalFor, monthDays, part, ridden, shade, spanOf, type Span } from './rings'

const TODAY = new Date(2026, 11, 30, 10) // a Wednesday
const span = (name: Span, back = 0) => {
  const { from, to } = spanOf(name, TODAY, back)
  return [dayKey(from), dayKey(to)]
}
const GOALS: Goals = { weekKm: 200, weekDays: 3, dayKm: null, paused: false, pausedUntil: null }

describe('the rings', () => {
  it('weeks start on Monday and run over the new year; months and years are calendar ones', () => {
    expect(span('week')).toEqual(['2026-12-28', '2027-01-03'])
    expect(span('week', 1)).toEqual(['2026-12-21', '2026-12-27'])
    expect(span('month', 1)).toEqual(['2026-11-01', '2026-11-30'])
    expect(span('month', 12)).toEqual(['2025-12-01', '2025-12-31'])
    expect(span('year')).toEqual(['2026-01-01', '2026-12-31'])
    expect(span('day')).toEqual(['2026-12-30', '2026-12-30'])
    const sunday = spanOf('week', new Date(2026, 11, 27))
    expect(dayKey(sunday.from)).toBe('2026-12-21')
  })

  it('adds up the km and the days with a ride inside the span', () => {
    const days = [
      { day: '2026-12-27', metres: 9_000, rides: ['a'] },
      { day: '2026-12-28', metres: 40_000, rides: ['b', 'c'] },
      { day: '2027-01-03', metres: 2_500, rides: ['d'] },
      { day: '2027-01-04', metres: 7_000, rides: ['e'] },
    ]
    const { from, to } = spanOf('week', TODAY)
    expect(ridden(days, from, to)).toEqual({ metres: 42_500, days: 2 })
  })

  it("a month's and a year's goal follow the week's; the day has km only", () => {
    const goal = (name: Span, goals = GOALS) => {
      const { from, to } = spanOf(name, TODAY)
      return goalFor(name, goals, from, to)
    }
    expect(goal('week')).toEqual({ km: 200, days: 3 })
    expect(goal('month')).toEqual({ km: 890, days: 13 })
    expect(goal('year')).toEqual({ km: 10_430, days: 156 })
    expect(goal('day', { ...GOALS, dayKm: 40 })).toEqual({ km: 40, days: null })
    expect(goal('month', { ...GOALS, weekKm: null, weekDays: 7 })).toEqual({ km: null, days: 31 })
  })

  it('a full ring stays full', () => {
    expect([part(50, 200), part(200, 200), part(900, 200)]).toEqual([0.25, 1, 1])
  })
})

describe('the year calendar', () => {
  it('shades a day by its km', () => {
    expect([0, 1, 49_999, 50_000, 100_000, 199_999, 200_000, 900_000].map(shade)).toEqual([
      0, 1, 1, 2, 3, 3, 4, 4,
    ])
  })

  it('puts the days under Monday to Sunday', () => {
    const february = monthDays(2028, 1) // a leap year; the 1st is a Tuesday
    expect(february.before).toBe(1)
    expect(february.days).toHaveLength(29)
    expect(february.days.at(-1)).toBe('2028-02-29')
  })
})
