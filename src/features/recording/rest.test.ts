import { describe, expect, it } from 'vitest'
import { asksFirst, countLines, phoneRideOver } from './phoneRide'
import { endAt, longStops, restedMs } from './rest'
import { emptyLog, finishRide, type RideLog, type RidePoint } from './rideLog'

/** A ride in the Android app that rests at a long stop (D97), from the recorder's own lines. */
const T = Date.UTC(2026, 11, 31, 10)
const MIN = 60
const p = (s: number, metres: number, acc = 5) =>
  `P,${T + s * 1000},${(56.95 + metres / 111_195).toFixed(6)},24.100000,${acc}\n`
const e = (s: number, kind: string, detail = '') =>
  `E,${T + s * 1000},${kind}${detail && `,${detail}`}\n`
const each = (from: number, to: number, step: number, line: (s: number) => string) => {
  let text = ''
  for (let s = from; s <= to; s += step) text += line(s)
  return text
}
/** 20 m a second from `metres` on. */
const riding = (from: number, to: number, metres: number) =>
  each(from, to, 1, (s) => p(s, metres + (s - from) * 20))
/** GPS wandering a few metres round one spot. */
const stood = (from: number, to: number, metres: number, step = 1) =>
  each(from, to, step, (s) => p(s, metres + (Math.floor(s / 60) % 2) * 15))
const ride = { log: emptyLog, startedAt: T, restarted: false, until: null }

/** 100 s of riding (2 km), then standing at 2000 m; the recorder rests after 30 minutes. */
const arrived = riding(0, 100, 0) + stood(101, 1900, 2000)
const rests = arrived + e(1900, 'resting', String(T + 100_000))
/** Back on the road after 50 minutes: felt at 3100 s, first heard 6 s later, then every second. */
const lunch =
  rests +
  stood(2020, 3090, 2000, 120) +
  e(3100, 'moved') +
  riding(3106, 3115, 2120) +
  e(3115, 'movingOn') +
  riding(3116, 3215, 2320)

const close = (value: number, wanted: number, within: number) =>
  expect(Math.abs(value - wanted)).toBeLessThanOrEqual(within)

describe('a long stop', () => {
  it('carries on with the same ride: no gap, no standing time, no wandered metres', () => {
    const { log, points } = countLines(lunch, ride, [])
    expect(log.rest).toBeNull()
    expect(log.rests).toHaveLength(1)
    const [rest] = log.rests!
    close((rest.from - T) / 1000, 100, 4)
    expect(rest.to).toBe(T + 3_100_000)
    expect(log.gaps).toEqual([])
    close(log.distanceM, 4300, 60)

    const endedAt = T + 3_215_000
    for (const autoPause of [true, false]) {
      const saved = finishRide(log, points, T, endedAt, autoPause)
      expect(saved.gaps).toEqual([])
      expect(saved.segments).toHaveLength(1)
      close(saved.distanceM, 4300, 60)
      // 100 s there and 115 s back on the road.
      close(saved.movingS, 215, 12)
      const [segment] = saved.segments
      for (let i = 1; i < segment.length; i++) {
        const seconds = segment[i][2] - segment[i - 1][2]
        const metres = (segment[i][1] - segment[i - 1][1]) * 111_195
        expect(seconds).toBeGreaterThan(0)
        // What the server would take for a hole.
        expect(seconds > 15 && Math.abs(metres) > 300).toBe(false)
      }
    }
  })

  it('counts the same however the file is read', () => {
    const whole = countLines(lunch, ride, [])
    const lines = lunch.split('\n').map((line) => `${line}\n`)
    for (const cuts of [
      [150, 1905],
      [1903, 1912],
      [1917, 1922],
    ]) {
      let log: RideLog = emptyLog
      let restarted = false
      const points: RidePoint[] = []
      for (const [i, cut] of [0, ...cuts].entries()) {
        const part = lines.slice(cut, cuts[i]).join('')
        const counted = countLines(part, { ...ride, log, restarted }, points)
        ;({ log, restarted } = counted)
        points.push(...counted.points)
      }
      expect(log).toEqual(whole.log)
      expect(points).toEqual(whole.points)
    }
  })

  it('marks what nobody heard of the riding, and nothing more', () => {
    // Moved at 3100 s, but GPS came only 40 s later, 800 m on.
    const late = rests + e(3100, 'moved') + riding(3140, 3150, 2800) + e(3150, 'movingOn')
    expect(countLines(late, ride, []).log.gaps).toEqual([[T + 3_100_000, T + 3_140_000]])
    // Felt while already far away: the time before isn't known to be standing.
    const far = rests + e(3100, 'moved') + riding(3110, 3120, 9000) + e(3120, 'movingOn')
    expect(countLines(far, ride, []).log.gaps).toEqual([[T + 1_900_000, T + 3_110_000]])
  })

  it('is still one stop after a walk or a jump', () => {
    const walk = rests + each(2000, 2200, 1, (s) => p(s, 2000 + (s - 2000))) + p(2400, 2000)
    const { log } = countLines(walk, ride, [])
    expect(log.rest?.away).toEqual([])
    expect(log.rest?.near.t).toBe(T + 2_400_000)
    expect(restedMs(log, T + 2_500_000)).toBe(T + 2_500_000 - log.rest!.from)
    close(log.distanceM, 2000, 60)
  })

  it('ends where the rider stopped: after 3 hours, a day, or End ride in the notification', () => {
    for (const [kind, endedBy] of [
      ['stoodStill', 'standing'],
      ['endedByRider', 'rider'],
    ]) {
      const { over, log, points } = countLines(rests + e(10_900, kind), ride, [])
      expect(over).toEqual({ endedAt: log.rest!.from, endedBy })
      const saved = finishRide(log, points, T, over!.endedAt)
      expect(saved.gaps).toEqual([])
      close(saved.distanceM, 2000, 60)
    }
    // End ride while riding: right there.
    expect(countLines(riding(0, 60, 0) + e(61, 'endedByRider'), ride, []).over).toEqual({
      endedAt: T + 61_000,
      endedBy: 'rider',
    })
  })

  it('Keep recording goes on counting; standing on makes it one longer stop', () => {
    const kept = rests + e(2000, 'keepOn') + stood(2001, 3900, 2000)
    const first = countLines(kept, ride, [])
    expect(first.log.rest).toBeNull()
    expect(first.log.rests![0].to).toBe(T + 2_000_000)
    const again = countLines(
      e(3900, 'resting', String(T + 2_000_000)),
      { ...ride, ...first },
      first.points,
    )
    expect(again.log.rests).toEqual([])
    close((again.log.rest!.from - T) / 1000, 100, 4)
    expect(again.log.rest!.since).toBe(T + 2_000_000)
  })

  it('goes on resting after the phone was shut down, with no gap at the same spot', () => {
    const back = countLines(rests + e(3000, 'started') + e(3000, 'resting', '1'), ride, [])
    expect(back.restarted).toBe(true)
    const there = countLines(p(3004, 2005), { ...ride, ...back }, back.points)
    expect(there.restarted).toBe(false)
    const on = countLines(
      riding(3105, 3125, 2100) + e(3125, 'movingOn'),
      { ...ride, ...there },
      back.points,
    )
    // The last reading at the stop was 101 s before: that is all nobody heard.
    expect(on.log.gaps).toEqual([[T + 3_004_000, T + 3_105_000]])

    // Ridden away while it was off: that is a gap.
    const gone = countLines(
      riding(3105, 3115, 9000) + e(3115, 'movingOn'),
      { ...ride, ...back },
      back.points,
    )
    expect(gone.log.gaps).toEqual([[T + 1_900_000, T + 3_105_000]])
    expect(gone.restarted).toBe(false)
  })

  it('takes nothing after Stop', () => {
    const { log } = countLines(rests, ride, [])
    const until = log.rest!.from
    const after = countLines(e(2000, 'keepOn') + p(2001, 2000), { ...ride, log, until }, [])
    expect(after.log).toEqual(log)
  })
})

describe('phoneRideOver', () => {
  const { log } = countLines(rests, ride, [])
  const { from } = log.rest!
  it('leaves a rest to the recorder, and ends it once that has been off for 3 hours', () => {
    const later = T + 100_000 + 3 * 3_600_000
    expect(phoneRideOver(log, T, later, true)).toBeNull()
    expect(phoneRideOver(log, T, later - 1, false)).toBeNull()
    expect(phoneRideOver(log, T, later, false)).toEqual({ endedAt: from, endedBy: 'standing' })
  })
  it('ends after a day, at the stop if it rests', () => {
    const day = T + 24 * 3_600_000
    expect(phoneRideOver(log, T, day, true)).toEqual({ endedAt: from, endedBy: 'day' })
    const { log: rode } = countLines(riding(0, 60, 0), ride, [])
    expect(phoneRideOver(rode, T, day, true)).toEqual({ endedAt: day, endedBy: 'day' })
  })
})

describe('End the ride here', () => {
  it('is offered only where a ride may have ended, and deletes what came after', () => {
    const { log, points } = countLines(lunch, ride, [])
    const [stop] = longStops(log)
    expect(asksFirst(log, 'standing')).toBe(true)
    const cut = endAt(log, points, stop.from)
    expect(cut.points.at(-1)![3]).toBe(stop.from)
    expect(longStops(cut.log)).toEqual([])
    const saved = finishRide(cut.log, cut.points, T, stop.from)
    close(saved.distanceM, 2000, 60)
    close(cut.log.distanceM, saved.distanceM, 20)
    expect(saved.gaps).toEqual([])

    // Still resting, or under 500 m before it: nothing to offer.
    expect(longStops(countLines(rests, ride, []).log)).toEqual([])
    expect(asksFirst(countLines(rests, ride, []).log, 'standing')).toBe(false)
    const early =
      riding(0, 10, 0) +
      stood(11, 1811, 200) +
      e(1811, 'resting') +
      riding(1900, 1950, 260) +
      e(1950, 'movingOn')
    expect(longStops(countLines(early, ride, []).log)).toEqual([])
  })
})
