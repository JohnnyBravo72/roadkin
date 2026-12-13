/**
 * The distance, jump and auto-pause code for recordings (M8 task 1, the December recording test;
 * M8 task 3 builds Record on it). Pure functions with no imports, so the GPX replay script
 * (scripts/replay-gpx.ts) runs the same code in Node.
 *
 * Speed is used only inside, to drop GPS jumps: nothing here returns or shows a speed (RK-150).
 */

/** One GPS reading: when (ms since 1970), where, and how accurate (metres). */
export interface Fix {
  t: number
  lat: number
  lon: number
  acc: number
}

/** A stretch of time, from and to in ms since 1970. */
export interface Span {
  from: number
  to: number
}

export const TRACK_RULES = {
  /** Readings less accurate than this are not used (the check-in rule is the same 50 m). */
  maxAccuracyM: 50,
  /** A step faster than this (252 km/h) is a GPS jump, never riding: the reading is dropped. */
  maxJumpMps: 70,
  /** After this many jumps in a row, the last kept reading was the wrong one: start again here. */
  jumpsBeforeReset: 3,
  /** Standing-still jitter: a reading counts once it is this far, or its accuracy, from the last. */
  minStepM: 10,
  /** Auto-pause: no counted movement for this long. */
  pauseAfterMs: 60_000,
  /** Stops listed in a report: auto-paused for at least this long. */
  stopReportMs: 120_000,
  /** A gap: no reading at all for longer than this. */
  gapMs: 60_000,
} as const

export type TrackRules = { [K in keyof typeof TRACK_RULES]: number }

const EARTH_RADIUS_M = 6_371_008.8

/** Great-circle distance in metres. */
export function distanceM(a: Pick<Fix, 'lat' | 'lon'>, b: Pick<Fix, 'lat' | 'lon'>): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLon = (b.lon - a.lon) * rad
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

export interface TrackSummary {
  /** Every reading received. */
  readings: number
  /** Readings used for the distance. */
  used: number
  /** Dropped as less accurate than maxAccuracyM. */
  inaccurate: number
  /** Dropped as GPS jumps. */
  jumps: number
  /** The distance: used readings, without standing-still jitter and auto-paused time. */
  distanceM: number
  /**
   * The part of distanceM counted across gaps: steps between used readings more than gapMs
   * apart, which can only be the straight line from before the gap to after it.
   */
  acrossGapsM: number
  /** Every used reading joined, for comparison. */
  rawDistanceM: number
  firstT: number | null
  lastT: number | null
  /** Time auto-paused (no counted movement for pauseAfterMs). */
  pausedMs: number
  movingMs: number
  /** Auto-paused stretches of at least stopReportMs. */
  stops: Span[]
  /** No reading at all for longer than gapMs. */
  gaps: Span[]
}

/** Runs a recording's readings through the rules. Readings may come in any order. */
export function analyseTrack(fixes: readonly Fix[], rules: TrackRules = TRACK_RULES): TrackSummary {
  const sorted = [...fixes].sort((a, b) => a.t - b.t)
  const gaps: Span[] = []
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].t - sorted[i - 1].t > rules.gapMs)
      gaps.push({ from: sorted[i - 1].t, to: sorted[i].t })
  }

  let inaccurate = 0
  let jumps = 0
  let jumpsInRow = 0
  let used = 0
  let distance = 0
  let acrossGaps = 0
  let raw = 0
  let firstT: number | null = null
  let lastT: number | null = null
  let lastUsed: Fix | null = null
  let anchor: Fix | null = null
  let lastMoveT = 0
  let pauseFrom: number | null = null
  const pauses: Span[] = []

  for (const fix of sorted) {
    if (!(fix.acc <= rules.maxAccuracyM)) {
      inaccurate++
      continue
    }
    // Whether this reading comes after a gap since the last one used.
    const afterGap = lastUsed !== null && fix.t - lastUsed.t > rules.gapMs
    if (lastUsed) {
      const dt = fix.t - lastUsed.t
      if (dt <= 0) continue
      const step = distanceM(lastUsed, fix)
      if ((step / dt) * 1000 > rules.maxJumpMps) {
        jumps++
        jumpsInRow++
        if (jumpsInRow < rules.jumpsBeforeReset) continue
        // The reading kept before the jumps was the wrong one: carry on from here, adding nothing.
        jumpsInRow = 0
        lastUsed = fix
        anchor = fix
        lastT = fix.t
        used++
        continue
      }
      jumpsInRow = 0
      raw += step
    }
    used++
    if (firstT === null) firstT = fix.t
    lastT = fix.t
    lastUsed = fix

    if (!anchor) {
      anchor = fix
      lastMoveT = fix.t
      continue
    }
    const moved = distanceM(anchor, fix)
    if (moved >= Math.max(rules.minStepM, fix.acc)) {
      distance += moved
      if (afterGap) acrossGaps += moved
      anchor = fix
      lastMoveT = fix.t
      if (pauseFrom !== null) {
        pauses.push({ from: pauseFrom, to: fix.t })
        pauseFrom = null
      }
    } else if (pauseFrom === null && fix.t - lastMoveT >= rules.pauseAfterMs) {
      pauseFrom = lastMoveT
    }
  }
  if (pauseFrom !== null && lastT !== null) pauses.push({ from: pauseFrom, to: lastT })

  const pausedMs = pauses.reduce((sum, p) => sum + (p.to - p.from), 0)
  const totalMs = firstT !== null && lastT !== null ? lastT - firstT : 0
  return {
    readings: sorted.length,
    used,
    inaccurate,
    jumps,
    distanceM: distance,
    acrossGapsM: acrossGaps,
    rawDistanceM: raw,
    firstT,
    lastT,
    pausedMs,
    movingMs: Math.max(0, totalMs - pausedMs),
    stops: pauses.filter((p) => p.to - p.from >= rules.stopReportMs),
    gaps,
  }
}
