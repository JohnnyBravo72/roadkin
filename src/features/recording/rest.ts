/**
 * A long stop in a ride recorded by the Android app (D97, changed 31 Dec 2026). After the rider's 30
 * or 60 minutes without moving the recorder doesn't end the ride: it rests, and looks only now and
 * then. The ride carries on by itself when the rider does, or ends where they stopped after 3 hours.
 * The time standing is a rest: not riding time, and not a gap. Pure functions, used by phoneRide.ts.
 */
import { addFix, arrivedAt, RIDE_RULES, totals, type RideLog, type RidePoint } from './rideLog'
import { distanceM, TRACK_RULES, type Fix } from './track'

export const REST_RULES = {
  /** So many readings away from the stop are held at most, until it is clear that the ride goes on. */
  awayMax: 900,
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
  /** The last reading at the stop. */
  near: Fix
  /** Readings away from it since: riding on, or only a walk. */
  away: Fix[]
  /** The phone felt that it was moved, after `near`. */
  movedAt: number | null
}

/** The rider has stood still for as long as they set. */
export function startRest(
  log: RideLog,
  points: readonly RidePoint[],
  at: number,
  since: number,
): RideLog {
  if (log.rest || !log.last) return log
  // Never from before a gap: nobody knows what happened in it.
  let from = Math.max(arrivedAt(points) ?? at, log.gaps.at(-1)?.[1] ?? 0)
  let rests = log.rests ?? []
  const { last } = log
  // Wandering round the stop isn't ridden: only the way from there to where it stands.
  const after = points.filter((point) => point[3] >= from)
  const way = after[0] ? distanceM({ lon: after[0][1], lat: after[0][2] }, last) : 0
  let metres = log.distanceM - totals(after).distanceM + way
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
    rests,
    rest: {
      from,
      since,
      spot: { lat: last.lat, lon: last.lon },
      near: last,
      away: [],
      movedAt: null,
    },
  }
}

/** A reading while resting: at the stop, or away from it. */
export function restFix(log: RideLog, fix: Fix): RideLog {
  const { rest } = log
  if (!rest || !(fix.acc <= TRACK_RULES.maxAccuracyM)) return log
  if (fix.t <= (rest.away.at(-1) ?? rest.near).t) return log
  if (distanceM(rest.spot, fix) <= RIDE_RULES.stoodM)
    return { ...log, rest: { ...rest, near: fix, away: [], movedAt: null } }
  const away = [...rest.away, fix]
  const near = away.length > REST_RULES.awayMax ? away.shift()! : rest.near
  return { ...log, rest: { ...rest, near, away } }
}

/** The rest is over at this moment, with the rider still at the stop. */
export function endRest(log: RideLog, to: number): { log: RideLog; points: RidePoint[] } {
  const { rest } = log
  if (!rest) return { log, points: [] }
  const at = { ...rest.near, t: Math.max(to, rest.near.t) }
  return {
    log: {
      ...log,
      // Its first metres away are at the stop still.
      distanceM: log.distanceM + distanceM(rest.spot, at),
      rest: null,
      rests: [...(log.rests ?? []), { from: rest.from, to: at.t, metres: log.distanceM }],
      last: at,
      anchor: at,
      jumpsInRow: 0,
      still: null,
    },
    points: [[log.piece, at.lon, at.lat, at.t]],
  }
}

/**
 * The rider rode on: the readings since the stop count now. What was ridden before the first of them
 * is a gap only as far as nobody heard it: from when the phone felt it was moved, if it did.
 * `restarted`: the recorder was off meanwhile, so that feeling says nothing about the time before.
 */
export function rideOn(
  log: RideLog,
  startedAt: number,
  restarted: boolean,
): { log: RideLog; points: RidePoint[] } {
  const { rest } = log
  if (!rest) return { log, points: [] }
  const [first] = rest.away
  let to = rest.near.t
  if (first && rest.movedAt !== null && !restarted && rest.movedAt > to && rest.movedAt < first.t) {
    const possible =
      (distanceM(rest.near, first) / (first.t - rest.movedAt)) * 1000 <= TRACK_RULES.maxJumpMps
    if (possible) to = rest.movedAt
  }
  const ended = endRest(log, to)
  let next = ended.log
  let interrupted = restarted
  for (const fix of rest.away) {
    const added = addFix(next, fix, startedAt, interrupted)
    if (added.log.last !== next.last) interrupted = false
    next = added.log
    if (added.point) ended.points.push(added.point)
  }
  return { log: next, points: ended.points }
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
