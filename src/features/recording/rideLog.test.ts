import { describe, expect, it } from 'vitest'
import {
  addFix,
  emptyLog,
  finishRide,
  overByItself,
  stillRiding,
  totals,
  unrecordedMs,
  type RideLog,
  type RidePoint,
} from './rideLog'

const START = Date.UTC(2026, 11, 28, 14, 0)
const M_PER_DEG = 111_195
const HALF_HOUR = 30 * 60_000

/** A made-up ride north: each step is a reading `s` seconds after the start, `m` metres on. */
function record(steps: { s: number; m: number; hidden?: boolean; acc?: number }[]) {
  let log: RideLog = emptyLog
  const points: RidePoint[] = []
  for (const { s, m, hidden = false, acc = 5 } of steps) {
    const fix = { t: START + s * 1000, lat: 56.95 + m / M_PER_DEG, lon: 24.1, acc }
    const result = addFix(log, fix, START, hidden)
    log = result.log
    if (result.point) points.push(result.point)
  }
  return { log, points }
}
/** A reading a second, 20 m apart. */
const ride = (s: number, m: number, seconds: number) =>
  Array.from({ length: seconds + 1 }, (_, i) => ({ s: s + i, m: m + i * 20 }))

describe('a recording', () => {
  it('adds up the steps', () => {
    const { log, points } = record(ride(0, 0, 100))
    expect(log.distanceM).toBeCloseTo(2000, 0)
    expect(totals(points).distanceM).toBeCloseTo(2000, 0)
    expect(log.gaps).toEqual([])
  })

  it('never counts the straight line across a locked phone, and says what is missing', () => {
    // 2 km, five minutes locked and 6 km further on, then 2 km.
    const back = ride(400, 8000, 100)
    const { log, points } = record([
      ...ride(0, 0, 100),
      { ...back[0], hidden: true },
      ...back.slice(1),
    ])
    expect(log.distanceM).toBeCloseTo(4000, 0)
    expect(log.gaps).toEqual([[START + 100_000, START + 400_000]])
    const done = finishRide(log, points, START, START + 500_000)
    expect(done.segments).toHaveLength(2)
    expect(done.distanceM).toBeCloseTo(4000, 0)
    expect(done.unrecordedMs).toBe(300_000)
    expect(done.movingS).toBe(200)
  })

  it('counts a few seconds in another app as a gap too', () => {
    const { log } = record([...ride(0, 0, 10), { s: 24, m: 500, hidden: true }])
    expect(log.distanceM).toBeCloseTo(200, 0)
    expect(unrecordedMs(log.gaps)).toBe(14_000)
  })

  it('back where the rider was, a locked phone is still not recorded, never a stop', () => {
    const { log } = record([...ride(0, 0, 10), { s: 400, m: 200, hidden: true }])
    expect(log.gaps).toHaveLength(1)
    expect(log.still?.ms).toBeLessThan(15_000)
  })

  it('a tunnel is a gap; standing still with few readings is not', () => {
    expect(record([...ride(0, 0, 10), { s: 40, m: 900 }]).log.gaps).toHaveLength(1)
    const stood = record([...ride(0, 0, 10), { s: 40, m: 203 }, { s: 70, m: 198 }])
    expect(stood.log.gaps).toEqual([])
    expect(stood.log.distanceM).toBeCloseTo(200, 0)
  })

  it('leaves out a GPS jump and poor readings', () => {
    const { log } = record([
      ...ride(0, 0, 10),
      { s: 11, m: 9000 },
      { s: 12, m: 240, acc: 400 },
      { s: 13, m: 260 },
    ])
    expect(log.distanceM).toBeCloseTo(260, 0)
  })

  it('says so when GPS took long to start, or was gone at the end', () => {
    const { log, points } = record(ride(90, 0, 100))
    expect(log.gaps).toEqual([[START, START + 90_000]])
    expect(finishRide(log, points, START, START + 400_000).gaps.at(-1)).toEqual([
      START / 1000 + 190,
      START / 1000 + 400,
    ])
  })

  it('leaves long stops out of the riding time, unless the rider turned auto-pause off', () => {
    // 100 s of riding, 5 minutes standing, 100 s of riding, then 100 s that wasn't recorded.
    const { log, points } = record([
      ...ride(0, 0, 100),
      ...Array.from({ length: 30 }, (_, i) => ({ s: 110 + 9 * i, m: 2000 })),
      ...ride(400, 2000, 100),
    ])
    const paused = finishRide(log, points, START, START + 600_000)
    const whole = finishRide(log, points, START, START + 600_000, false)
    expect(paused.movingS).toBeGreaterThan(190)
    expect(paused.movingS).toBeLessThan(205)
    expect(whole.movingS).toBe(500)
    expect(whole.distanceM).toBe(paused.distanceM)
  })

  it('sends times in order, inside the ride, and gaps that never overlap', () => {
    const { log, points } = record([
      ...ride(30, 0, 50),
      { s: 200, m: 5000, hidden: true },
      { s: 300, m: 9000, hidden: true },
      ...ride(301, 9020, 50),
    ])
    const { segments, gaps } = finishRide(log, points, START, START + 351_000)
    const times = segments.flat().map((point) => point[2])
    expect(times).toEqual([...times].sort((a, b) => a - b))
    const edges = gaps.flat()
    expect(edges).toEqual([...edges].sort((a, b) => a - b))
  })
})

describe('a recording that ends by itself', () => {
  const parked = (from: number, minutes: number) =>
    Array.from({ length: minutes * 6 }, (_, i) => ({
      s: from + 10 * (i + 1),
      m: 2000 + (i % 2) * 15,
    }))

  it('after half an hour in one place, at the moment the rider got there', () => {
    const { log, points } = record([...ride(0, 0, 100), ...parked(100, 31)])
    const over = overByItself(log, points, START, START + 1_970_000, HALF_HOUR)
    expect(over?.endedBy).toBe('standing')
    expect(over!.endedAt - START).toBeLessThanOrEqual(100_000)
    expect(over!.endedAt - START).toBeGreaterThan(95_000)
    // The wandering GPS of the half hour isn't in it.
    expect(finishRide(log, points, START, over!.endedAt).distanceM).toBeLessThan(2001)
  })

  it('not when the rider said they are still riding', () => {
    const { log, points } = record([...ride(0, 0, 100), ...parked(100, 31)])
    expect(overByItself(stillRiding(log), points, START, START + 1_970_000, HALF_HOUR)).toBeNull()
  })

  it('a phone locked for an hour never ends it; three hours without a reading do', () => {
    const { log, points } = record([...ride(0, 0, 100), { s: 3700, m: 2000, hidden: true }])
    expect(overByItself(log, points, START, START + 3_701_000, HALF_HOUR)).toBeNull()
    expect(overByItself(log, points, START, START + 15_000_000, HALF_HOUR)).toEqual({
      endedAt: START + 3_700_000,
      endedBy: 'no_readings',
    })
  })

  it('after 24 hours at the latest', () => {
    const { log, points } = record(ride(0, 0, 10))
    expect(overByItself(log, points, START, START + 86_400_000, HALF_HOUR)?.endedBy).toBe('day')
  })
})
