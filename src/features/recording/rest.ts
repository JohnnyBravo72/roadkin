/**
 * A long stop in a ride recorded by the Android app (D97). After 15 minutes without riding
 * the recorder (RecorderService.java, STILL_MS) doesn't end the ride: it rests, and looks only now and
 * then. The ride carries on by itself when the rider does, or ends where they stopped after 3 hours.
 * The time in between is a rest: not riding time, and not a gap. A walk in it, however long, is
 * neither ridden nor "not recorded" (1 Jan 2027); the recorder tells walking from riding
 * (Riding.java) and says when the riding began. A queue that creeps forward is no walk: once the
 * ride goes on from further along, its metres count (crept()). Pure functions, used by phoneRide.ts.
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
  /** And only at a stop this long: not at a coffee stop. */
  askAfterMs: 30 * 60_000,
  /** The way through a queue: a place on it every so many metres, and back at one of them. */
  trailM: 20,
  /** Someone who comes back to a place after at least this far went off on foot. */
  roundM: 100,
  /** A walk is steady: in every ten seconds of a minute or more between these. A queue stops and goes. */
  paceOverMs: 10_000,
  walkFromMps: 0.6,
  walkToMps: 2.4,
  steadyMs: 60_000,
  /** So much of the way steadily on foot: it was a walk. */
  walkShare: 0.6,
  /** Standing this long in a queue is a rest in it. */
  standMs: 15 * 60_000,
  /** What the server takes for a hole: so long without a reading, and so far. */
  holeMs: 15_000,
  holeM: 300,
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
  /** Where the phone went while resting, before the readings held: a place every 20 m. */
  trail?: Fix[]
  /** And when it moved as steadily as someone on foot. */
  walks?: Walk[]
  /** As they were before the rest: the piece, the gaps, and the rest this one goes on from. */
  was?: { piece: number; gaps: RideLog['gaps']; rest: PastRest | null }
}

type Walk = readonly [from: number, to: number]

export type PastRest = NonNullable<RideLog['rests']>[number]

type Place = Pick<Fix, 'lat' | 'lon'>
const place = (point: RidePoint): Place => ({ lon: point[1], lat: point[2] })

/** When the rider got off: nothing after `rodeAt` was ridden, but the last metres may have been slow. */
function gotOff(points: readonly RidePoint[], rodeAt: number): RidePoint | null {
  const first = points.findIndex((_, i) => !(points[i + 1]?.[3] <= rodeAt))
  const since = points.slice(Math.max(0, first))
  // GPS that wanders while the rider gets off hides the pause, but not the walk after it.
  const walk = walksAmong(since).at(0)
  for (const [i, point] of since.entries()) {
    const next = since[i + 1]
    if (!next || next[3] - point[3] > REST_RULES.gotOffMs || point[3] === walk?.[0]) return point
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
 * The rider hasn't ridden for 15 minutes. `rodeAt`: when they last did, as the recorder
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
  const goesOn = !!before && before.to >= from
  if (goesOn) {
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
      trail: [],
      walks: [],
      was: { piece: log.piece, gaps: log.gaps, rest: goesOn ? before : null },
    },
  }
}

/** A reading while resting. */
export function restFix(log: RideLog, fix: Fix): RideLog {
  const { rest } = log
  if (!rest || !(fix.acc <= TRACK_RULES.maxAccuracyM)) return log
  if (fix.t <= (rest.away.at(-1) ?? rest.near).t) return log
  const away = [...rest.away, fix]
  if (away.length <= REST_RULES.heldMax) return { ...log, rest: { ...rest, away } }
  const trail = further(rest.trail?.at(-1), rest.near)
    ? [...(rest.trail ?? []), rest.near]
    : rest.trail
  const walks = onFootFrom([rest.near, ...away], 0, REST_RULES.paceOverMs, rest.walks ?? [])
  return { ...log, rest: { ...rest, near: away.shift()!, away, trail, walks } }
}

/** What a recorder that starts again must know of the rest: since when, and the last reading. */
export function lastHeard({ since, near, away }: Rest) {
  const { t, lat, lon } = away.at(-1) ?? near
  return { since, heard: t, lat, lon }
}

/** The rest is over at this moment, where the rider is now. */
export function endRest(log: RideLog, points: readonly RidePoint[], to: number) {
  const { rest } = log
  if (!rest) return { log, points: [] }
  const held = [rest.near, ...rest.away]
  const now = held.at(-1)!
  return crept(log, points, held, to) ?? goOn(log, now, to)
}

/**
 * Adds the time from this reading to the next one if it was steadily on foot, judged by the first
 * reading at least `overMs` later. Steps in a row make one walk; those too short to tell go.
 */
function onFootFrom(
  readings: readonly (Place & { t: number })[],
  i: number,
  overMs: number,
  walks: readonly Walk[],
): Walk[] {
  const all = [...walks]
  const [at, next] = [readings[i], readings[i + 1]]
  let later = i + 1
  while (later < readings.length && readings[later].t - at.t < overMs) later++
  const then = readings[later]
  if (!next || !then) return all
  const pace = (distanceM(at, then) / (then.t - at.t)) * 1000
  if (pace < REST_RULES.walkFromMps || pace > REST_RULES.walkToMps) return all
  const last = all.at(-1)
  if (last?.[1] === at.t) return [...all.slice(0, -1), [last[0], next.t]]
  return [...(last && !isWalk(last) ? all.slice(0, -1) : all), [at.t, next.t]]
}
/** The walks these kept points tell of: they lie 10 m apart or more. */
function walksAmong(points: readonly RidePoint[]): Walk[] {
  const places = points.map((point) => ({ ...place(point), t: point[3] }))
  let walks: Walk[] = []
  for (let i = 0; i < places.length; i++) walks = onFootFrom(places, i, 0, walks)
  return walks.filter(isWalk)
}
const isWalk = ([from, to]: Walk) => to - from >= REST_RULES.steadyMs

/** Far enough from the last place for a new one, as sure as GPS is. */
const further = (last: Place | undefined, fix: Fix) =>
  !last || distanceM(last, fix) >= Math.max(REST_RULES.trailM, fix.acc)

/**
 * The ride goes on further along than where it stopped. Was the way there ridden, in a traffic jam, a
 * queue for a ferry or on it? Then it counts, without the walks from it and back; standing for long in
 * it is a rest. `held`: the readings up to the one the riding begins with, which goes on from `to`.
 * Null: the rider is still at the stop, or walked there, steadily and nowhere faster.
 */
function crept(
  log: RideLog,
  points: readonly RidePoint[],
  held: readonly Fix[],
  to: number,
): { log: RideLog; points: RidePoint[] } | null {
  const rest = log.rest!
  const from = held.at(-1)!
  const { was } = rest
  if (!was || distanceM(rest.left ?? rest.spot, from) <= RIDE_RULES.stoodM) return null

  const inside = (t: number, { from: a, to: b }: { from: number; to: number }) => t > a && t < b
  const begin = points.findLast((point) => point[3] <= rest.from)?.[3] ?? rest.from
  const kept = points.filter(
    (point) => point[3] >= begin && !(was.rest && inside(point[3], was.rest)),
  )
  // Every place on the way: the points kept before it rested, then the readings since.
  const places: (Place & { t: number })[] = kept.map((point) => ({ ...place(point), t: point[3] }))
  const lastKept = points.at(-1)?.[3] ?? 0
  for (const fix of [...(rest.trail ?? []), ...held.slice(0, -1)])
    if (fix.t > lastKept && further(places.at(-1), fix)) places.push(fix)
  places.push({ lat: from.lat, lon: from.lon, t: Math.max(to, from.t) })

  // Back at a place on the way: what lies between was a walk, and the vehicle stood there.
  const way: (Place & { t: number; metres: number })[] = []
  let off: { from: number; to: number }[] = []
  for (const next of places) {
    const last = way.at(-1)
    let metres = last ? last.metres + distanceM(last, next) : 0
    const back = way.findIndex(
      (past) =>
        metres - past.metres >= REST_RULES.roundM && distanceM(past, next) <= REST_RULES.trailM,
    )
    if (back >= 0) {
      const at = way[back]
      off = [...off.filter((walk) => walk.from < at.t), { from: at.t, to: next.t }]
      way.length = back + 1
      metres = at.metres + distanceM(at, next)
    }
    way.push({ ...next, metres })
  }

  // Steadily on foot: before it rested as far as the kept points tell (10 m apart), then by every reading.
  let walks = [...walksAmong(kept), ...(rest.walks ?? [])]
  for (let i = 0; i < held.length; i++) walks = onFootFrom(held, i, REST_RULES.paceOverMs, walks)
  walks = walks.filter(isWalk)
  let walked = 0
  for (let i = 1; i < way.length; i++) {
    const middle = (way[i - 1].t + way[i].t) / 2
    if (walks.some(([a, b]) => middle >= a && middle <= b))
      walked += way[i].metres - way[i - 1].metres
  }
  if (walked >= way.at(-1)!.metres * REST_RULES.walkShare) return null

  const stands = off.slice()
  const gaps = was.gaps.filter(([a, b]) => !off.some((walk) => a >= walk.from && b <= walk.to))
  const ridden: RidePoint[] = []
  let { piece } = was
  for (const [i, next] of way.entries()) {
    const last = way[i - 1]
    const onWay = last && !off.some((walk) => walk.from === last.t)
    if (onWay && next.t - last.t >= REST_RULES.standMs) stands.push({ from: last.t, to: next.t })
    if (next.t <= lastKept) continue
    if (onWay && next.t - last.t > REST_RULES.holeMs && distanceM(last, next) > REST_RULES.holeM) {
      piece++
      gaps.push([last.t, next.t])
    }
    ridden.push([piece, next.lon, next.lat, next.t])
  }
  const all = [...kept, ...ridden].filter((point) => !off.some((walk) => inside(point[3], walk)))
  const metresAt = (t: number) =>
    log.distanceM + totals(all.filter((point) => point[3] <= t)).distanceM
  const at = { ...from, t: Math.max(to, from.t) }
  return {
    log: {
      ...log,
      piece,
      gaps,
      distanceM: metresAt(Infinity),
      rest: null,
      rests: [
        ...(log.rests ?? []),
        ...(was.rest ? [was.rest] : []),
        ...stands
          .sort((a, b) => a.from - b.from)
          .map((stand) => ({ ...stand, metres: metresAt(stand.from) })),
      ],
      last: at,
      anchor: at,
      jumpsInRow: 0,
      still: null,
    },
    points: ridden,
  }
}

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
  points: readonly RidePoint[],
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
  const ended =
    (began !== null && crept(log, points, held.slice(0, first + 1), from.t)) || goOn(log, from, to)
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

/** Stops of half an hour or more the rider rode on from, where the ride may really have ended. */
export const longStops = (log: RideLog): LongStop[] =>
  (log.rests ?? []).filter(
    ({ from, to, metres }) =>
      to - from >= REST_RULES.askAfterMs &&
      metres >= RIDE_RULES.minRideM &&
      log.distanceM - metres >= REST_RULES.riddenAfterM,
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
