/**
 * What a recording counts (M8 task 3, RK-172, D93). Pure functions, fed one GPS reading at a time.
 *
 * A ride is a row of pieces. A stretch without readings (the phone locked, a call, another app, a
 * tunnel) ends one piece and the next reading starts another. Only steps inside a piece count, so
 * the straight line across a gap is never ridden distance, and the gap is remembered as "not
 * recorded", never as a stop: nobody knows what happened in it.
 *
 * Speed is used only inside, to drop GPS jumps: nothing here returns or shows one (RK-150).
 */
import { restedMs, type Rest } from './rest'
import { distanceM, TRACK_RULES, type Fix } from './track'

export const RIDE_RULES = {
  /** With the page in front: no reading for longer than this, and the rider moved, is a gap. */
  gapMs: 15_000,
  /** Having moved less than this since the last reading, the rider just stood still. */
  stoodM: 50,
  /** The page was hidden in between: a gap from this on, moved or not. */
  hiddenGapMs: 5_000,
  /** "Still riding?": standing still means staying this close to one spot. */
  stillM: 200,
  /** On the web the ride is over after this long there. In the Android app it rests (rest.ts). */
  standMs: 30 * 60_000,
  /** Without a reading for this long the ride is over: it ended at the last one. */
  quietMs: 3 * 3_600_000,
  /** The longest ride. */
  dayMs: 24 * 3_600_000,
  /** The server refuses shorter rides. */
  minRideM: 500,
} as const

/** A kept point: which piece, longitude, latitude, when (ms). */
export type RidePoint = readonly [piece: number, lng: number, lat: number, t: number]

export interface RideLog {
  distanceM: number
  /** The current piece's number; -1 before the first reading. */
  piece: number
  /** When nothing was recorded, in ms. */
  gaps: [from: number, to: number][]
  /** The last reading used, and the last kept point. */
  last: Fix | null
  anchor: Fix | null
  jumpsInRow: number
  /** The spot the rider has stayed near, and for how long as far as was recorded. */
  still: { lat: number; lon: number; ms: number } | null
  /** Long stops in the Android app's rides (rest.ts); `metres`: ridden before it. */
  rests?: { from: number; to: number; metres: number }[]
  /** The one it rests at now. */
  rest?: Rest | null
}

export const emptyLog: RideLog = {
  distanceM: 0,
  piece: -1,
  gaps: [],
  last: null,
  anchor: null,
  jumpsInRow: 0,
  still: null,
}

/**
 * One more reading. `interrupted`: the page was hidden, or closed, at some moment since the last
 * one. Answers the new log, and the point to keep if there is one.
 */
export function addFix(
  log: RideLog,
  fix: Fix,
  startedAt: number,
  interrupted: boolean,
): { log: RideLog; point: RidePoint | null } {
  if (!(fix.acc <= TRACK_RULES.maxAccuracyM) || fix.t < startedAt) return { log, point: null }
  const { last, anchor } = log

  /** A new piece from here; what lies before it since `from` wasn't recorded. */
  const newPiece = (from: number | null) => {
    const piece = log.piece + 1
    const moved = !log.still || distanceM(log.still, fix) > RIDE_RULES.stillM
    return {
      log: {
        ...log,
        piece,
        gaps: from === null ? log.gaps : [...log.gaps, [from, fix.t] as [number, number]],
        last: fix,
        anchor: fix,
        jumpsInRow: 0,
        // Time that wasn't recorded never counts towards standing still.
        still: moved ? { lat: fix.lat, lon: fix.lon, ms: 0 } : log.still,
      },
      point: [piece, fix.lon, fix.lat, fix.t] as const,
    }
  }

  if (!last || !anchor) return newPiece(fix.t - startedAt > RIDE_RULES.gapMs ? startedAt : null)

  const dt = fix.t - last.t
  if (dt <= 0) return { log, point: null }
  const step = distanceM(last, fix)

  const gap = interrupted
    ? dt > RIDE_RULES.hiddenGapMs
    : dt > RIDE_RULES.gapMs && step > RIDE_RULES.stoodM
  if (gap) return newPiece(last.t)

  if ((step / dt) * 1000 > TRACK_RULES.maxJumpMps) {
    // A GPS jump. After a few in a row the reading before them was the wrong one: carry on here.
    if (log.jumpsInRow + 1 >= TRACK_RULES.jumpsBeforeReset) return newPiece(last.t)
    return { log: { ...log, jumpsInRow: log.jumpsInRow + 1 }, point: null }
  }

  const near = log.still !== null && distanceM(log.still, fix) <= RIDE_RULES.stillM
  const next: RideLog = {
    ...log,
    last: fix,
    jumpsInRow: 0,
    still: near ? { ...log.still!, ms: log.still!.ms + dt } : { lat: fix.lat, lon: fix.lon, ms: 0 },
  }
  const moved = distanceM(anchor, fix)
  // Standing still, GPS wanders a few metres: that adds nothing.
  if (moved < Math.max(TRACK_RULES.minStepM, fix.acc)) return { log: next, point: null }
  return {
    log: { ...next, distanceM: log.distanceM + moved, anchor: fix },
    point: [log.piece, fix.lon, fix.lat, fix.t],
  }
}

/** The rider asked to keep recording: standing still is counted from now. */
export const stillRiding = (log: RideLog): RideLog =>
  log.still ? { ...log, still: { ...log.still, ms: 0 } } : log

export const unrecordedMs = (gaps: readonly (readonly [number, number])[]): number =>
  gaps.reduce((sum, [from, to]) => sum + (to - from), 0)

/** Metres and riding time of these points: steps inside a piece, without stops over a minute. */
export function totals(points: readonly RidePoint[]): { distanceM: number; movingMs: number } {
  let metres = 0
  let movingMs = 0
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]]
    if (a[0] !== b[0]) continue
    metres += distanceM({ lon: a[1], lat: a[2] }, { lon: b[1], lat: b[2] })
    if (b[3] - a[3] < TRACK_RULES.pauseAfterMs) movingMs += b[3] - a[3]
  }
  return { distanceM: metres, movingMs }
}

/** When the rider got to the spot where the points end: a stop's wandering GPS isn't riding. */
export function arrivedAt(points: readonly RidePoint[]): number | null {
  const end = points.at(-1)
  if (!end) return null
  const spot = { lon: end[1], lat: end[2] }
  for (let i = points.length - 2; i >= 0; i--) {
    if (distanceM({ lon: points[i][1], lat: points[i][2] }, spot) > RIDE_RULES.stoodM)
      return points[i + 1][3]
  }
  return points[0][3]
}

export type EndedBy = 'rider' | 'standing' | 'no_readings' | 'day'

/** Whether a recording is over by itself at this moment, and when it ended. */
export function overByItself(
  log: RideLog,
  points: readonly RidePoint[],
  startedAt: number,
  now: number,
): { endedAt: number; endedBy: EndedBy } | null {
  if (now - startedAt >= RIDE_RULES.dayMs)
    return { endedAt: startedAt + RIDE_RULES.dayMs, endedBy: 'day' }
  if (log.last && now - log.last.t >= RIDE_RULES.quietMs)
    return { endedAt: log.last.t, endedBy: 'no_readings' }
  if (log.still && log.still.ms >= RIDE_RULES.standMs)
    return { endedAt: arrivedAt(points) ?? now, endedBy: 'standing' }
  return null
}

export interface FinishedRide {
  segments: [lng: number, lat: number, t: number][][]
  gaps: [from: number, to: number][]
  distanceM: number
  movingS: number
  unrecordedMs: number
}

/** The ride as it is saved: everything up to its end, in pieces, times in unix seconds. */
export function finishRide(
  log: RideLog,
  points: readonly RidePoint[],
  startedAt: number,
  endedAt: number,
  /** Off: stops count as riding time too (RK-213). What wasn't recorded, or a long stop, never does. */
  autoPause = true,
): FinishedRide {
  const { rests = [], rest } = log
  // At a long stop GPS wanders: none of that is ridden.
  const stood = (t: number) =>
    rests.some(({ from, to }) => t > from && t < to) || (rest ? t > rest.from : false)
  const kept = points.filter((point) => point[3] <= endedAt && !stood(point[3]))
  const segments: [number, number, number][][] = []
  let piece = -1
  for (const [of, lng, lat, t] of kept) {
    if (of !== piece) {
      segments.push([])
      piece = of
    }
    segments.at(-1)!.push([Number(lng.toFixed(6)), Number(lat.toFixed(6)), t / 1000])
  }
  const gaps = log.gaps
    .filter(([from]) => from < endedAt)
    .map(([from, to]) => [from, Math.min(to, endedAt)] as [number, number])
  // Nothing heard at the end (or at all) is a gap too.
  const heard = Math.max(startedAt, log.last?.t ?? startedAt, gaps.at(-1)?.[1] ?? 0)
  if (endedAt - heard > TRACK_RULES.gapMs) gaps.push([heard, endedAt])
  const { distanceM: metres, movingMs } = totals(kept)
  const outMs = endedAt - startedAt - unrecordedMs(gaps) - restedMs(log, endedAt)
  return {
    segments,
    gaps: gaps.map(([from, to]) => [from / 1000, to / 1000]),
    distanceM: metres,
    movingS: Math.round((autoPause ? movingMs : Math.max(0, outMs)) / 1000),
    unrecordedMs: unrecordedMs(gaps),
  }
}
