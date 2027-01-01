/**
 * A long stop in a ride recorded by the Android app (D97, changed 31 Dec 2026). After the rider's 30
 * or 60 minutes without riding the recorder doesn't end the ride: it rests, and looks only now and
 * then. The ride carries on by itself when the rider does, or ends where they stopped after 3 hours.
 * The time in between is a rest: not riding time, and not a gap. A walk in it, however long, is
 * neither ridden nor "not recorded" (1 Jan 2027); the recorder tells walking from riding
 * (Riding.java) and says when the riding began. Pure functions, used by phoneRide.ts.
 */
import { addFix, arrivedAt, RIDE_RULES, totals, type RideLog, type RidePoint } from './rideLog'
import { distanceM, TRACK_RULES, type Fix } from './track'

export const REST_RULES = {
  /** So many readings are held at most: the recorder finds the riding's start within 5 minutes. */
  heldMax: 600,
  /** The next kept point comes this much later: the rider got off, and walked only after that. */
  gotOffMs: 20_000,
  /** Missing readings on foot are no gap: up to this long, and no further than a walk. */
  walkedMs: 10 * 60_000,
  walkedMps: 2,
  walkedM: 300,
  /** Rolled slowly out from where the vehicle stood: this near to it, and so long before. */
  vehicleM: 30,
  rolledMs: 3 * 60_000,
  /** "End the ride here" is offered once the rider has gone at least this far from the stop. */
  riddenAfterM: 300,
} as const

/** The stop the ride rests at now. */
export interface Rest {
  /** When the rider got there: where the ride ends if it ends here. */
  from: number
  /** Since when the recorder counts the 3 hours: later than `from` after "Keep recording". */
  since: number
  spot: { lat: number; lon: number }
  /** Where the vehicle was left, and where the ride stops counting: up to 50 m before it. */
  left?: { lat: number; lon: number }
  stop?: { lat: number; lon: number }
  /** The oldest reading held, and those since: at the stop, on foot, or riding on. */
  near: Fix
  away: Fix[]
  /** When the phone last felt that it was moved. */
  movedAt: number | null
  /** The recorder was off until then. */
  offUntil?: number
}

type Place = Pick<Fix, 'lat' | 'lon'>
const place = (point: RidePoint): Place => ({ lon: point[1], lat: point[2] })

/** When the rider got off: nothing after `rodeAt` was ridden, but the last metres may have been slow. */
function gotOff(points: readonly RidePoint[], rodeAt: number): RidePoint | null {
  for (let i = 0; i < points.length; i++) {
    const next = points[i + 1]
    if (next && next[3] <= rodeAt) continue
    if (!next || next[3] - points[i][3] > REST_RULES.gotOffMs) return points[i]
  }
  return null
}

/** Whether what wasn't recorded here can only have been a walk. */
function onFoot(points: readonly RidePoint[], [from, to]: readonly [number, number]): boolean {
  const before = points.findLast((point) => point[3] <= from)
  const after = points.find((point) => point[3] >= to)
  if (!before || !after || to - from > REST_RULES.walkedMs) return false
  const metres = distanceM(place(before), place(after))
  return metres <= REST_RULES.walkedM || metres <= (REST_RULES.walkedMps * (to - from)) / 1000
}

/**
 * The rider hasn't ridden for as long as they set. `rodeAt`: when they last did, as the recorder
 * heard; recorders before 0.9.61 didn't say.
 */
export function startRest(
  log: RideLog,
  points: readonly RidePoint[],
  at: number,
  since: number,
  rodeAt: number | null = null,
): RideLog {
  if (log.rest || !log.last) return log
  const arrived = arrivedAt(points) ?? at
  const off = rodeAt !== null ? gotOff(points, rodeAt) : null
  let from = Math.min(arrived, off?.[3] ?? arrived)
  // Never from before a gap: nobody knows what happened in it, unless it was only part of a walk.
  const gaps = log.gaps.filter(
    (gap) => rodeAt === null || gap[0] < from || gap[0] < rodeAt || !onFoot(points, gap),
  )
  from = Math.max(from, gaps.at(-1)?.[1] ?? 0)
  let rests = log.rests ?? []
  const { last } = log
  // Wandering round the stop, or a walk from it, isn't ridden.
  const after = points.filter((point) => point[3] >= from)
  const stop = points.findLast((point) => point[3] <= from) ?? after[0]
  let metres = log.distanceM - totals(after).distanceM
  const before = rests.at(-1)
  if (before && before.to >= from) {
    // "Keep recording", and still at the same spot: one stop.
    from = before.from
    metres = before.metres
    rests = rests.slice(0, -1)
  }
  return {
    ...log,
    distanceM: Math.max(0, metres),
    // Gaps of the walk made pieces of their own: the ride goes on with the one it stopped in.
    piece: stop?.[0] ?? log.piece,
    gaps,
    rests,
    rest: {
      from,
      since,
      spot: { lat: last.lat, lon: last.lon },
      left: off ? place(off) : { lat: last.lat, lon: last.lon },
      stop: stop && place(stop),
      near: last,
      away: [],
      movedAt: null,
    },
  }
}

/** A reading while resting. */
export function restFix(log: RideLog, fix: Fix): RideLog {
  const { rest } = log
  if (!rest || !(fix.acc <= TRACK_RULES.maxAccuracyM)) return log
  if (fix.t <= (rest.away.at(-1) ?? rest.near).t) return log
  const away = [...rest.away, fix]
  const near = away.length > REST_RULES.heldMax ? away.shift()! : rest.near
  return { ...log, rest: { ...rest, near, away } }
}

/** What a recorder that starts again must know of the rest: since when, and the last reading. */
export function lastHeard({ since, near, away }: Rest) {
  const { t, lat, lon } = away.at(-1) ?? near
  return { since, heard: t, lat, lon }
}

/** The rest is over at this moment, where the rider is now. */
export const endRest = (log: RideLog, to: number) =>
  log.rest ? goOn(log, log.rest.away.at(-1) ?? log.rest.near, to) : { log, points: [] }

/** The ride goes on from this reading, at this moment. */
function goOn(log: RideLog, from: Fix, to: number): { log: RideLog; points: RidePoint[] } {
  const rest = log.rest!
  const at = { ...from, t: Math.max(to, from.t) }
  // From where it stopped, as far as GPS can tell. Further off the rider walked there: that is
  // neither ridden nor a gap, so a new piece begins.
  const same = distanceM(rest.left ?? rest.spot, at) <= RIDE_RULES.stoodM
  const metres = distanceM(rest.stop ?? rest.spot, at)
  const piece = same ? log.piece : log.piece + 1
  return {
    log: {
      ...log,
      piece,
      distanceM: log.distanceM + (same ? metres : 0),
      rest: null,
      rests: [...(log.rests ?? []), { from: rest.from, to: at.t, metres: log.distanceM }],
      last: at,
      anchor: at,
      jumpsInRow: 0,
      still: null,
    },
    points: [[piece, at.lon, at.lat, at.t]],
  }
}

/**
 * The rider rode on: the readings since the riding began count now, and nothing of a walk before it.
 * `began`: the time of its first reading, as the recorder heard; recorders before 0.9.61 didn't
 * say, and then it is the last reading at the stop. Between that one and the next there is a gap
 * only as far as nobody heard it: from when the phone felt it was moved, if it did. `restarted`: no
 * reading has come since the recorder was off.
 */
export function rideOn(
  log: RideLog,
  startedAt: number,
  restarted: boolean,
  began: number | null,
): { log: RideLog; points: RidePoint[] } {
  const { rest } = log
  if (!rest) return { log, points: [] }
  const held = [rest.near, ...rest.away]
  let first =
    began === null
      ? held.findLastIndex((fix) => distanceM(rest.spot, fix) <= RIDE_RULES.stoodM)
      : held.findIndex((fix) => fix.t >= began)
  if (first < 0) first = began === null ? 0 : held.length - 1
  if (began !== null) first = rolledFrom(held, first, rest.left ?? rest.spot)
  const [from, next] = held.slice(first)
  const { movedAt, offUntil } = rest
  const offBefore = (fix: Fix) => offUntil !== undefined && fix.t < offUntil
  let to = from.t
  if (next && movedAt !== null && !offBefore(from) && movedAt > to && movedAt < next.t) {
    const possible = (distanceM(from, next) / (next.t - movedAt)) * 1000 <= TRACK_RULES.maxJumpMps
    if (possible) to = movedAt
  }
  const ended = goOn(log, from, to)
  let now = ended.log
  let interrupted = restarted || (offBefore(from) && !!next && !offBefore(next))
  for (const fix of held.slice(first + 1)) {
    const added = addFix(now, fix, startedAt, interrupted)
    if (added.log.last !== now.last) interrupted = false
    now = added.log
    if (added.point) ended.points.push(added.point)
  }
  return { log: now, points: ended.points }
}

/** Out of a car park at walking pace: from the vehicle's place on, if every moment since was heard. */
function rolledFrom(held: readonly Fix[], began: number, left: Place): number {
  for (let i = began; i >= 0; i--) {
    if (held[began].t - held[i].t > REST_RULES.rolledMs) break
    if (i < began && held[i + 1].t - held[i].t > RIDE_RULES.gapMs) break
    if (distanceM(left, held[i]) <= REST_RULES.vehicleM) return i
  }
  return began
}

export interface LongStop {
  from: number
  to: number
}

/** Long stops the rider rode on from, where the ride may really have ended. */
export const longStops = (log: RideLog): LongStop[] =>
  (log.rests ?? []).filter(
    ({ metres }) =>
      metres >= RIDE_RULES.minRideM && log.distanceM - metres >= REST_RULES.riddenAfterM,
  )

/** The ride ended at this stop: nothing of what came after it stays. */
export function endAt(
  log: RideLog,
  points: readonly RidePoint[],
  from: number,
): { log: RideLog; points: RidePoint[] } {
  const stop = log.rests?.find((rest) => rest.from === from)
  if (!stop) return { log, points: [...points] }
  const kept = points.filter((point) => point[3] <= from)
  const end = kept.at(-1)
  const last = end ? { t: end[3], lon: end[1], lat: end[2], acc: 0 } : null
  return {
    points: kept,
    log: {
      distanceM: totals(kept).distanceM,
      piece: end?.[0] ?? -1,
      gaps: log.gaps.filter(([, to]) => to <= from),
      last,
      anchor: last,
      jumpsInRow: 0,
      still: null,
      rests: log.rests!.filter((rest) => rest.to <= from),
      rest: null,
    },
  }
}

/** How long was stood in rests, up to now or the ride's end. */
export const restedMs = (log: RideLog, until: number): number =>
  (log.rests ?? []).reduce(
    (sum, { from, to }) => sum + Math.max(0, Math.min(to, until) - from),
    0,
  ) + (log.rest ? Math.max(0, until - log.rest.from) : 0)
