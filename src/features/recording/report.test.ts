import { describe, expect, it } from 'vitest'
import {
  buildReport,
  checkGaps,
  clock,
  duration,
  hiddenSpans,
  parseKm,
  referenceDiff,
} from './report'
import type { TestSession } from './session'
import type { Fix } from './track'

// Made-up readings only.
const T0 = Date.UTC(2026, 11, 12, 10, 0, 0)
const LAT = 56.95
const LON = 24.1

function north(from: number, seconds: number, mps: number, startM = 0): Fix[] {
  return Array.from({ length: seconds + 1 }, (_, s) => ({
    t: from + s * 1000,
    lat: LAT + (startM + s * mps) / 111_195,
    lon: LON,
    acc: 5,
  }))
}

function session(extra: Partial<TestSession> = {}): TestSession {
  return {
    version: 1,
    startedAt: T0,
    stoppedAt: T0 + 30 * 60_000,
    app: '0.5.0 · abc1234',
    device: 'Android · installed app',
    fixes: [],
    events: [{ t: T0, kind: 'started' }],
    signals: [],
    ...extra,
  }
}

describe('report helpers', () => {
  it('writes durations the short way', () => {
    expect(duration(40_000)).toBe('40 s')
    expect(duration(155_000)).toBe('2 min 35 s')
    expect(duration(600_000)).toBe('10 min')
    expect(duration(3_900_000)).toBe('1 h 05 min')
  })

  it('reads the reference km with a comma or a point', () => {
    expect(parseKm('41,3')).toBe(41.3)
    expect(parseKm(' 41.3 ')).toBe(41.3)
    expect(parseKm('')).toBeNull()
    expect(parseKm('abc')).toBeNull()
    expect(parseKm('0')).toBeNull()
  })

  it('compares with the reference app in per cent', () => {
    expect(referenceDiff(42_000, 40)).toBeCloseTo(5)
    expect(referenceDiff(38_000, 40)).toBeCloseTo(-5)
    expect(referenceDiff(42_000, null)).toBeNull()
  })

  it('finds when the page was hidden, also when it never came back', () => {
    const events = [
      { t: T0, kind: 'started' as const },
      { t: T0 + 60_000, kind: 'hidden' as const },
      { t: T0 + 180_000, kind: 'visible' as const },
      { t: T0 + 300_000, kind: 'hidden' as const },
    ]
    expect(hiddenSpans(events, T0 + 400_000)).toEqual([
      { from: T0 + 60_000, to: T0 + 180_000 },
      { from: T0 + 300_000, to: T0 + 400_000 },
    ])
  })

  it('counts only the part of a gap with the page in front', () => {
    const [gap] = checkGaps(
      [{ from: T0, to: T0 + 300_000 }],
      [{ from: T0 + 30_000, to: T0 + 300_000 }],
    )
    expect(gap.visibleMs).toBe(30_000)
  })
})

describe('buildReport', () => {
  it('passes a drive without gaps, within 5 % of the reference, and shows no position', () => {
    const fixes = north(T0, 1800, 20)
    const report = buildReport(session({ fixes }), 35.5)
    expect(report.summary.distanceM).toBeGreaterThan(35_900)
    expect(report.text).toContain('Distance: 36.00 km')
    expect(report.text).toContain('Across gaps, as straight lines: 0.00 km')
    expect(report.text).toContain('RoadKin +1.4 %')
    expect(report.text).toContain('Check 1, no gap over 1 min with the page in front: PASS')
    expect(report.text).toContain('Check 2, distance within 5 % of the reference app: PASS')
    // Times, gaps and distances only (the project owner's choice): never a coordinate.
    expect(report.text).not.toMatch(/56\.9|24\.1/)
  })

  it('fails check 1 for a gap with the page in front, not for one with the screen locked', () => {
    const fixes = [...north(T0, 120, 15), ...north(T0 + 300_000, 120, 15, 4_500)]
    const hiddenGap = session({
      fixes,
      events: [
        { t: T0, kind: 'started' },
        { t: T0 + 125_000, kind: 'hidden' },
        { t: T0 + 299_000, kind: 'visible' },
      ],
    })
    expect(buildReport(hiddenGap, null).text).toContain('page in front: PASS')
    expect(buildReport(hiddenGap, null).text).toContain('page hidden')
    // The gap's km: the straight line from 1.8 km to 4.5 km north, whatever the road did.
    expect(buildReport(hiddenGap, null).text).toContain('Across gaps, as straight lines: 2.70 km')

    const visibleGap = buildReport(session({ fixes }), null)
    expect(visibleGap.screenOnGaps).toHaveLength(1)
    expect(visibleGap.text).toContain('page in front: FAIL (1)')
    expect(visibleGap.text).toContain(
      'Check 2, distance within 5 % of the reference app: enter the reference km',
    )
  })

  it('judges nothing when the page was on screen under 80 % of the time, and says how much', () => {
    const run = (hiddenFrom: number) =>
      buildReport(
        session({
          fixes: north(T0, 600, 20),
          stoppedAt: T0 + 1_000_000,
          events: [
            { t: T0, kind: 'started' },
            { t: T0 + hiddenFrom, kind: 'hidden' },
          ],
        }),
        12,
      ).text
    // Made up like the two iPhone runs of 28 December: about 10 % and under 1 % on screen.
    expect(run(100_000)).toContain('RoadKin on screen: 10 % of the time')
    expect(run(100_000)).toContain(
      'page in front: Not enough time on screen to judge (10 %, at least 80 % needed)',
    )
    expect(run(100_000)).toContain(
      'reference app: Not enough time on screen to judge (10 %, at least 80 % needed)',
    )
    expect(run(4_000)).toContain('RoadKin on screen: under 1 % of the time')
    expect(run(799_000)).toContain('to judge (79 %')
    for (const from of [4_000, 100_000, 799_000]) expect(run(from)).not.toContain('PASS')

    expect(run(800_000)).toContain('RoadKin on screen: 80 % of the time')
    expect(run(800_000)).toContain('page in front: PASS')
    expect(run(800_000)).toContain('reference app: PASS')
  })

  it('counts the page as in front again after Resume, when the phone had closed it', () => {
    const report = buildReport(
      session({
        fixes: north(T0, 60, 20),
        stoppedAt: T0 + 1_000_000,
        events: [
          { t: T0, kind: 'started' },
          { t: T0 + 100_000, kind: 'hidden' },
          { t: T0 + 190_000, kind: 'reopened' },
          { t: T0 + 200_000, kind: 'resumed' },
        ],
      }),
      null,
    )
    expect(report.onScreen).toBeCloseTo(0.9)
  })

  it('lists the page events and the signals, late and missed ones too', () => {
    const report = buildReport(
      session({
        events: [
          { t: T0, kind: 'started' },
          { t: T0 + 400_000, kind: 'hidden' },
          { t: T0 + 1_000_000, kind: 'visible' },
          { t: T0 + 1_100_000, kind: 'offline' },
        ],
        signals: [
          {
            due: T0 + 300_000,
            sent: T0 + 300_500,
            answeredAfterMs: 400,
            missedBefore: 0,
            visible: true,
            online: true,
          },
          {
            due: T0 + 900_000,
            sent: T0 + 1_000_100,
            answeredAfterMs: 300,
            missedBefore: 1,
            visible: true,
            online: true,
          },
          {
            due: T0 + 1_200_000,
            sent: T0 + 1_200_200,
            answeredAfterMs: null,
            missedBefore: 0,
            visible: true,
            online: false,
            error: 'network',
          },
        ],
      }),
      null,
    )
    expect(report.text).toContain(
      `${clock(T0 + 400_000)} page hidden (screen locked, or another app in front)`,
    )
    expect(report.text).toContain('Check 3, the page noted each time it stopped: 2 noted')
    expect(report.text).toContain('3 sent, 2 answered, 1 missed')
    expect(report.text).toContain(`sent 1 min 40 s late at ${clock(T0 + 1_000_100)}`)
    expect(report.text).toContain('no answer (network)')
  })
})
