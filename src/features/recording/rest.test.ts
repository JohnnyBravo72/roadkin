import { describe, expect, it } from 'vitest'
import { asksFirst, countLines, phoneRideOver } from './phoneRide'
import { endAt, lastHeard, longStops, restedMs } from './rest'
import { emptyLog, finishRide, type RideLog, type RidePoint } from './rideLog'

/** A ride in the Android app that rests at a long stop (D97), from the recorder's own lines. */
const T = Date.UTC(2026, 11, 31, 10)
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
    expect(lastHeard(log.rest!)).toMatchObject({ since: T + 100_000, heard: T + 2_400_000 })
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

/**
 * As the recorder of 0.9.61 tells it: when the rider last rode, and when the riding began again. How
 * it knows: RidingTest.java.
 */
describe('a walk during a stop', () => {
  /** On foot, 1.4 m a second from `metres` on; back with a negative `pace`. */
  const walking = (from: number, to: number, metres: number, pace = 1.4, step = 1) =>
    each(from, to, step, (s) => p(s, metres + (s - from) * pace))
  const resting = (at: number, rode: number) =>
    e(at, 'resting', `${T + rode * 1000} ${T + rode * 1000}`)
  const count = (text: string, until: number) => {
    const { log, points } = countLines(text, ride, [])
    // Ended while resting, a ride ends at the stop (RecordingProvider.tsx).
    return { log, points, saved: finishRide(log, points, T, log.rest?.from ?? T + until * 1000) }
  }
  /** What the server would take for a hole. */
  const holes = ({ segments }: ReturnType<typeof finishRide>) =>
    segments.flatMap((segment) =>
      segment.filter(
        ([, lat, t], i) =>
          i > 0 && t - segment[i - 1][2] > 15 && Math.abs(lat - segment[i - 1][1]) * 111_195 > 300,
      ),
    )

  /** 2 km, off the vehicle, and on foot at once: 30 minutes along the beach, heard all the way. */
  const beach = riding(0, 100, 0) + stood(101, 160, 2000) + walking(161, 1901, 2000)
  const farOff = 2000 + 1740 * 1.4

  it('counts no metre of it and no gap, there and back, however far', () => {
    const back =
      beach +
      resting(1901, 101) +
      // Heard only now and then, then every second, then not at all for a while.
      walking(1960, 2200, farOff + 80, 1.4, 60) +
      walking(2201, 2500, farOff + 420) +
      walking(2900, 5200, farOff + 840, -1.4, 1) +
      stood(5201, 5400, 2000, 60)
    const home = count(back, 5400)
    expect(home.log.rest).not.toBeNull()
    close(home.log.distanceM, 2000, 40)
    // GPS wanders while getting off: up to 20 s of that.
    close((home.log.rest!.from - T) / 1000, 100, 24)
    expect(home.saved.gaps).toEqual([])
    close(home.saved.distanceM, 2000, 40)

    // And back at the vehicle, riding on: one piece, as after any stop.
    const on = count(
      back + riding(5401, 5430, 2010) + e(5430, 'movingOn', String(T + 5_401_000)),
      5430,
    )
    expect(on.log.gaps).toEqual([])
    expect(on.saved.segments).toHaveLength(1)
    close(on.saved.distanceM, 2000 + 590, 50)
    close(on.log.distanceM, on.saved.distanceM, 5)
    close(on.saved.movingS, 130, 24)
  })

  it('a walk with no GPS for a while is no gap either, a ride nobody heard is', () => {
    const indoors =
      riding(0, 100, 0) +
      stood(101, 160, 2000) +
      walking(161, 400, 2000) +
      walking(700, 1901, 2400) +
      resting(1901, 101)
    const walked = count(indoors, 2000)
    expect(walked.log.gaps).toEqual([])
    close(walked.saved.distanceM, 2000, 40)
    expect(walked.saved.segments).toHaveLength(1)

    const away = riding(0, 100, 0) + stood(101, 160, 2000) + stood(700, 2500, 9000)
    const ridden = count(away + resting(2500, 700), 2600)
    expect(ridden.log.gaps).toHaveLength(1)
    expect(ridden.log.rest!.from).toBe(T + 700_000)
  })

  it('a walk and then riding on: counted from where the riding began, without the way there', () => {
    // Another vehicle, over 2 km from the first.
    const text =
      beach +
      resting(1901, 101) +
      walking(1902, 2000, farOff) +
      stood(2001, 2030, farOff + 137) +
      riding(2031, 2130, farOff + 137) +
      e(2130, 'movingOn', String(T + 2_029_000))
    const { log, saved } = count(text, 2130)
    expect(log.gaps).toEqual([])
    expect(saved.gaps).toEqual([])
    expect(saved.segments).toHaveLength(2)
    expect(holes(saved)).toEqual([])
    close(saved.distanceM, 2000 + 1980, 60)
    close(log.distanceM, saved.distanceM, 5)
    close(saved.movingS, 200, 30)
  })

  it('slow riding in town after a stop counts from the vehicle on, lights and all', () => {
    const text =
      arrived +
      resting(1900, 101) +
      stood(1960, 2980, 2000, 60) +
      e(2990, 'moved', 'accelerometer') +
      stood(2995, 3000, 2000) +
      // Out of a car park at walking pace, 90 m; a street, a red light, and on.
      walking(3001, 3060, 2000, 1.5) +
      walking(3061, 3080, 2090, 5) +
      stood(3081, 3140, 2190) +
      walking(3141, 3200, 2190, 5)
    const { log, saved } = count(text + e(3200, 'movingOn', String(T + 3_058_000)), 3200)
    expect(log.gaps).toEqual([])
    expect(saved.segments).toHaveLength(1)
    close(saved.distanceM, 2000 + 90 + 100 + 295, 60)
    close(log.distanceM, saved.distanceM, 5)
  })

  it('driving off past the stop is one piece, also when heard a little late', () => {
    // It counts up to 2 km less 50 m, the vehicle stands at 2 km, and is first heard 40 m on.
    const text = arrived + resting(1900, 101) + stood(1960, 3000, 2000, 60)
    const { saved } = count(
      text + riding(3001, 3100, 2040) + e(3100, 'movingOn', String(T + 3_001_000)),
      3100,
    )
    expect(saved.segments).toHaveLength(1)
    close(saved.distanceM, 2040 + 1980, 40)
  })

  it('marks only what nobody heard of driving off', () => {
    const before = arrived + resting(1900, 101) + stood(1960, 3000, 2000, 60)
    const heard = riding(3060, 3080, 2600) + e(3080, 'movingOn', String(T + 2_980_000))
    // Felt 20 s before GPS was there, or not at all.
    const felt = count(before + e(3040, 'moved', 'accelerometer') + heard, 3080)
    expect(felt.log.gaps).toEqual([[T + 3_040_000, T + 3_060_000]])
    const silent = count(before + heard, 3080)
    expect(silent.log.gaps).toEqual([[T + 2_980_000, T + 3_060_000]])
    close(silent.saved.distanceM, 2000 + 400, 40)
  })

  it('on foot after Keep recording is still the same stop', () => {
    const kept = count(
      beach + resting(1901, 101) + e(2000, 'keepOn') + walking(2001, 3800, farOff),
      3800,
    )
    expect(kept.log.rest).toBeNull()
    const again = countLines(
      e(3800, 'resting', `${T + 2_000_000} ${T + 101_000}`),
      { ...ride, log: kept.log },
      kept.points,
    )
    expect(again.log.rests).toEqual([])
    close(again.log.distanceM, 2000, 40)
  })
})

/** Traffic jams, ferries, level crossings: after 15 minutes without riding it rests, but no km are lost. */
describe('a slow queue', () => {
  /** Forward by a few cars every so often: `move` s at `pace`, then standing, over and over. */
  const queue = (from: number, to: number, metres: number, move = 8, every = 40, pace = 2.5) =>
    each(from, to, 1, (s) => {
      const on = s - from
      return p(s, metres + (Math.floor(on / every) * move + Math.min(on % every, move)) * pace)
    })
  const resting = (at: number, rode: number) =>
    e(at, 'resting', `${T + rode * 1000} ${T + rode * 1000}`)
  const on = (at: number, began: number) => e(at, 'movingOn', String(T + began * 1000))
  const walking = (from: number, to: number, metres: number, pace: number) =>
    each(from, to, 1, (s) => p(s, metres + (s - from) * pace))
  const count = (text: string, until: number) => {
    const { log, points } = countLines(text, ride, [])
    return { log, saved: finishRide(log, points, T, T + until * 1000) }
  }

  it('creeping forward for 50 minutes and then riding on costs no km and is no gap', () => {
    // 2 km, 75 times 20 m, and on: it rested after the first 15 minutes of it.
    const text =
      riding(0, 100, 0) +
      queue(101, 1000, 2000) +
      resting(1000, 100) +
      queue(1001, 3100, 2000 + 450 + 10) +
      riding(3101, 3200, 3520) +
      on(3125, 3101)
    // The line that ends the rest comes while riding on.
    const lines = text.split('\n')
    const moved = lines.pop() || lines.pop()!
    lines.splice(
      lines.findIndex((line) => line.startsWith(`P,${T + 3_126_000}`)),
      0,
      moved,
    )
    const { log, saved } = count(lines.join('\n') + '\n', 3200)
    expect(log.rest).toBeNull()
    expect(saved.gaps).toEqual([])
    expect(saved.segments).toHaveLength(1)
    close(saved.distanceM, 3520 + 1980, 110)
    close(log.distanceM, saved.distanceM, 5)
    // It never stood for long, so nothing is asked when saving.
    expect(longStops(log)).toEqual([])
  })

  it('also when GPS was read only once a minute', () => {
    const slow = riding(0, 100, 0) + stood(101, 1000, 2000) + resting(1000, 100)
    const minutes = each(1060, 2980, 60, (s) => p(s, 2000 + (s - 1000) * 0.5))
    const { log, saved } = count(
      slow + minutes + riding(3000, 3030, 3000) + on(3030, 3000) + riding(3031, 3100, 3620),
      3100,
    )
    expect(saved.gaps).toEqual([])
    expect(saved.segments).toHaveLength(1)
    close(saved.distanceM, 5000, 110)
    close(log.distanceM, saved.distanceM, 5)
  })

  it('tells a quick queue from a walk, though both get as far in a minute', () => {
    // 30 m in ten seconds and ten seconds' standing; and someone on foot, GPS wandering 2 m.
    const quick = (from: number, to: number, metres: number) => queue(from, to, metres, 10, 20, 3)
    const onFoot = (from: number, to: number, metres: number) =>
      each(from, to, 1, (s) => p(s, metres + (s - from) * 1.5 + Math.sin(s) * 2))
    for (const [move, adds] of [
      [quick, 3090],
      [onFoot, 0],
    ] as const) {
      const text =
        riding(0, 100, 0) +
        stood(101, 130, 2000) +
        move(131, 1000, 2000) +
        resting(1000, 100) +
        move(1001, 2200, 2000 + 1305) +
        riding(2201, 2230, 5100) +
        on(2230, 2201)
      const { log, saved } = count(text, 2230)
      expect(saved.gaps).toEqual([])
      close(saved.distanceM, 2000 + adds + 580, 110)
      close(log.distanceM, saved.distanceM, 5)
    }
  })

  it('a walk from the queue and back adds nothing to it', () => {
    const text =
      riding(0, 100, 0) +
      queue(101, 1000, 2000) +
      resting(1000, 100) +
      // At 2460 m: to the kiosk 400 m off and back, then the queue moves again.
      walking(1001, 1300, 2460, 1.4) +
      walking(1301, 1600, 2880, -1.4) +
      queue(1601, 2400, 2460) +
      riding(2401, 2430, 2860) +
      on(2430, 2401)
    const { log, saved } = count(text, 2430)
    expect(saved.gaps).toEqual([])
    close(saved.distanceM, 2860 + 580, 110)
    close(log.distanceM, saved.distanceM, 5)
  })

  it('a ferry or a closed level crossing: on from the same spot, or from the other side', () => {
    const before = riding(0, 100, 0) + stood(101, 1000, 2000) + resting(1000, 100)
    const crossing = count(
      before + stood(1060, 1500, 2000, 60) + riding(1501, 1530, 2010) + on(1530, 1501),
      1530,
    )
    expect(crossing.saved.segments).toHaveLength(1)
    close(crossing.saved.distanceM, 2590, 60)
    expect(longStops(crossing.log)).toEqual([])

    // 900 m across at 3 m a second, too slow to be taken for riding.
    const ferry = count(
      before + walking(1060, 1360, 2000, 3) + riding(1400, 1440, 2900) + on(1440, 1400),
      1440,
    )
    expect(ferry.saved.gaps).toEqual([])
    close(ferry.saved.distanceM, 2900 + 800, 110)
  })

  it('standing for long in the middle of it is a rest, and Keep recording loses nothing', () => {
    const text =
      riding(0, 100, 0) +
      queue(101, 1000, 2000) +
      resting(1000, 100) +
      queue(1001, 1400, 2460) +
      stood(1460, 4000, 2660, 60) +
      riding(4001, 4040, 2670) +
      on(4040, 4001)
    const { log, saved } = count(text, 4040)
    close(saved.distanceM, 2670 + 780, 110)
    close(log.distanceM, saved.distanceM, 5)
    expect(log.rests).toHaveLength(1)
    expect(longStops(log)).toHaveLength(1)
    close(restedMs(log, T + 4_040_000) / 1000, 2600, 70)

    const kept = count(
      riding(0, 100, 0) +
        queue(101, 1000, 2000) +
        resting(1000, 100) +
        queue(1001, 1400, 2460) +
        e(1400, 'keepOn') +
        queue(1401, 1800, 2660),
      1800,
    )
    expect(kept.saved.segments).toHaveLength(1)
    close(kept.saved.distanceM, 2860, 110)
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

    // A coffee stop, under half an hour: nothing is asked.
    const coffee = (until: number) =>
      riding(0, 100, 0) +
      stood(101, 1000, 2000) +
      e(1000, 'resting', `${T + 100_000} ${T + 100_000}`) +
      stood(1060, until, 2000, 60) +
      riding(until + 1, until + 40, 2010) +
      e(until + 40, 'movingOn', String(T + (until + 1) * 1000))
    expect(longStops(countLines(coffee(1840), ride, []).log)).toEqual([])
    expect(longStops(countLines(coffee(1980), ride, []).log)).toHaveLength(1)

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
