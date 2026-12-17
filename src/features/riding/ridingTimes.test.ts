import { describe, expect, it } from 'vitest'
import { ridingFor, ridingUntil } from './ridingTimes'

/** Local times, as the phone has them: the test holds in any time zone. */
const at = (day: number, hour: number, minute = 0) => new Date(2026, 5, day, hour, minute)
const until = (start: Date, back: Date | null = null) =>
  ridingUntil(start.toISOString(), back?.toISOString() ?? null)

describe('when a ride-out takes riding mode with it', () => {
  it('ends at the planned end, at midnight or after ten hours, whichever comes first', () => {
    expect(until(at(6, 10), at(6, 14))).toEqual(at(6, 14))
    expect(until(at(6, 10))).toEqual(at(6, 20))
    expect(until(at(6, 18))).toEqual(at(7, 0))
    expect(until(at(6, 10), at(9, 23))).toEqual(at(6, 20))
  })
})

describe('how long it has been on', () => {
  it('counts hours and minutes', () => {
    const start = at(6, 10)
    expect(ridingFor(start.toISOString(), at(6, 10).getTime())).toBe('0:00')
    expect(ridingFor(start.toISOString(), at(6, 11, 5).getTime())).toBe('1:05')
    expect(ridingFor(start.toISOString(), at(6, 9).getTime())).toBe('0:00')
  })
})
