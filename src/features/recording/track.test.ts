import { describe, expect, it } from 'vitest'
import { analyseTrack, distanceM, type Fix } from './track'

// Made-up tracks only (never a real ride, CLAUDE.md): a point in a field and straight lines.
const START = { lat: 56.95, lon: 24.1 }
const M_PER_DEG_LAT = 111_195
const T0 = Date.UTC(2026, 11, 12, 10, 0, 0)

/** Readings once a second, heading north at `mps` for `seconds`, starting `from` metres north. */
function drive(
  seconds: number,
  mps: number,
  opts: { from?: number; t?: number; acc?: number } = {},
) {
  const fixes: Fix[] = []
  const from = opts.from ?? 0
  const t = opts.t ?? T0
  for (let s = 0; s <= seconds; s++) {
    fixes.push({
      t: t + s * 1000,
      lat: START.lat + (from + s * mps) / M_PER_DEG_LAT,
      lon: START.lon,
      acc: opts.acc ?? 5,
    })
  }
  return fixes
}

/** Standing still at `metres` north for `seconds`, with a few metres of GPS jitter. */
function standStill(seconds: number, metres: number, t: number) {
  const wobble = [0, 3, -2, 4, -4, 1, -3, 2]
  return Array.from({ length: seconds + 1 }, (_, s) => ({
    t: t + s * 1000,
    lat: START.lat + (metres + wobble[s % wobble.length]) / M_PER_DEG_LAT,
    lon: START.lon + wobble[(s + 3) % wobble.length] / 60_600,
    acc: 8,
  }))
}

describe('distanceM', () => {
  it('measures a degree of latitude as about 111.2 km', () => {
    expect(distanceM(START, { lat: START.lat + 1, lon: START.lon })).toBeCloseTo(111_195, -1)
  })
})

describe('analyseTrack', () => {
  it('measures a straight drive, with no pause and no gap', () => {
    const s = analyseTrack(drive(600, 20))
    expect(s.distanceM).toBeGreaterThan(11_950)
    expect(s.distanceM).toBeLessThan(12_050)
    expect(s.rawDistanceM).toBeCloseTo(s.distanceM, -1)
    expect(s.pausedMs).toBe(0)
    expect(s.movingMs).toBe(600_000)
    expect(s.gaps).toEqual([])
    expect(s.stops).toEqual([])
  })

  it('adds nothing for standing-still jitter; a pause counts from when movement stopped', () => {
    const s = analyseTrack(standStill(300, 0, T0))
    expect(s.distanceM).toBe(0)
    expect(s.rawDistanceM).toBeGreaterThan(100)
    // Paused once a minute has passed without movement, counted from the start: all 5 minutes.
    expect(s.pausedMs).toBe(300_000)
    expect(s.movingMs).toBe(0)
    expect(s.stops).toEqual([{ from: T0, to: T0 + 300_000 }])
  })

  it('lists a 10-minute stop between two drives and counts both drives', () => {
    const first = drive(300, 15)
    const stopAt = first[first.length - 1].t
    const stop = standStill(600, 4500, stopAt + 1000)
    const second = drive(300, 15, { from: 4500, t: stopAt + 602_000 })
    const s = analyseTrack([...first, ...stop, ...second])
    expect(s.distanceM).toBeGreaterThan(8_900)
    expect(s.distanceM).toBeLessThan(9_100)
    expect(s.stops).toHaveLength(1)
    expect(s.stops[0].to - s.stops[0].from).toBeGreaterThan(590_000)
    expect(s.stops[0].to - s.stops[0].from).toBeLessThan(620_000)
  })

  it('drops a GPS jump and readings less accurate than 50 m', () => {
    const fixes = drive(120, 15)
    fixes[60] = { ...fixes[60], lat: fixes[60].lat + 2_000 / M_PER_DEG_LAT }
    fixes[80] = { ...fixes[80], acc: 120 }
    const s = analyseTrack(fixes)
    expect(s.jumps).toBe(1)
    expect(s.inaccurate).toBe(1)
    expect(s.used).toBe(119)
    expect(s.distanceM).toBeGreaterThan(1_780)
    expect(s.distanceM).toBeLessThan(1_820)
  })

  it('starts again when the first reading was the wrong one', () => {
    const wrong = { t: T0 - 1000, lat: START.lat + 0.5, lon: START.lon, acc: 10 }
    const s = analyseTrack([wrong, ...drive(60, 10)])
    expect(s.jumps).toBe(3)
    // Counted from the third reading of the drive, where it started again.
    expect(s.distanceM).toBeGreaterThan(560)
    expect(s.distanceM).toBeLessThan(600)
  })

  it('reports a gap of over a minute without readings, in any order', () => {
    const before = drive(60, 15)
    const after = drive(60, 15, { from: 60 * 15 + 180 * 15, t: T0 + 240_000 })
    const s = analyseTrack([...after, ...before])
    expect(s.gaps).toEqual([{ from: T0 + 60_000, to: T0 + 240_000 }])
    // Across the gap only the straight line counts: 2.7 km, from 900 m to 3 600 m north.
    expect(s.distanceM).toBeGreaterThan(4_400)
    expect(s.acrossGapsM).toBeGreaterThan(2_690)
    expect(s.acrossGapsM).toBeLessThan(2_710)
  })

  it('counts nothing across gaps on a drive without one', () => {
    expect(analyseTrack(drive(600, 20)).acrossGapsM).toBe(0)
  })

  it('handles no readings', () => {
    const s = analyseTrack([])
    expect(s).toMatchObject({ readings: 0, used: 0, distanceM: 0, firstT: null, movingMs: 0 })
  })
})
