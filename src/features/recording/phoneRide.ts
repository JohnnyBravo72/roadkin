import type { PhoneRecorder } from './phoneRecorder'
import { parseLines } from './phoneRecorder'
import { endRest, longStops, restFix, rideOn, startRest } from './rest'
import {
  addFix,
  arrivedAt,
  RIDE_RULES,
  type EndedBy,
  type RideLog,
  type RidePoint,
} from './rideLog'

/**
 * A ride recorded by the Android app's own recorder (docs/NATIVE_APP_PLAN.md, N3). It writes every
 * reading into the ride's file on the phone, page or no page; here the page counts them into the ride
 * as if it had heard them itself. So a locked phone or a closed page is no gap: only missing readings
 * are, and the time the recorder itself was off.
 */
export interface PhonePlace {
  /** How far the ride's file has been counted: kept together with the ride, so nothing counts twice. */
  next: number
  /** The recorder started again, and no reading has come since. */
  restarted: boolean
}

export const phoneStart: PhonePlace = { next: 0, restarted: false }

export interface Counted {
  log: RideLog
  /** The points to keep, in order. */
  points: RidePoint[]
  restarted: boolean
  /** The recorder ended the ride: 3 hours without moving, or "End ride" in its notification. */
  over: { endedAt: number; endedBy: EndedBy } | null
}

/** Counts these lines into the ride, up to its end: `until`, a day, or what the recorder says. */
export function countLines(
  text: string,
  ride: { log: RideLog; startedAt: number; restarted: boolean; until: number | null },
  earlier: readonly RidePoint[],
): Counted {
  const points: RidePoint[] = []
  let { log, restarted } = ride
  const all = () => [...earlier, ...points]
  const take = (next: { log: RideLog; points: RidePoint[] }) => {
    log = next.log
    // A point at the end of a rest may already be there.
    const lastT = (points.at(-1) ?? earlier.at(-1))?.[3] ?? 0
    points.push(...next.points.filter((point) => point[3] > lastT))
  }
  const lastMoment = Math.min(ride.until ?? Infinity, ride.startedAt + RIDE_RULES.dayMs)
  for (const line of text.split('\n')) {
    const { fixes, events } = parseLines(line)
    const [event] = events
    if (event?.kind === 'recorderStarted') {
      restarted = log.last !== null
      if (log.rest) log = { ...log, rest: { ...log.rest, movedAt: null, offUntil: event.t } }
    } else if (event && event.t <= lastMoment) {
      if (event.kind === 'resting') {
        // Since when, and when the rider last rode.
        const [since, rodeAt] = (event.detail ?? '').split(' ').map(Number)
        log = startRest(log, all(), event.t, since || event.t, rodeAt || null)
      } else if (event.kind === 'moved' && log.rest)
        log = { ...log, rest: { ...log.rest, movedAt: event.t } }
      else if (event.kind === 'movingOn' && log.rest) {
        take(rideOn(log, all(), ride.startedAt, restarted, Number(event.detail) || null))
        restarted = false
      } else if (event.kind === 'keepOn') take(endRest(log, all(), event.t))
      else if (event.kind === 'stoodStill' && ride.until === null) {
        const endedAt = log.rest?.from ?? arrivedAt(all()) ?? event.t
        return { log, points, restarted, over: { endedAt, endedBy: 'standing' } }
      } else if (event.kind === 'endedByRider' && ride.until === null) {
        const endedAt = log.rest?.from ?? event.t
        return { log, points, restarted, over: { endedAt, endedBy: 'rider' } }
      }
    }
    const [fix] = fixes
    if (!fix || fix.t > lastMoment) continue
    if (log.rest) {
      const rested = restFix(log, fix)
      // Heard again: the rest itself knows until when the recorder was off.
      if (rested !== log) restarted = false
      log = rested
      continue
    }
    const added = addFix(log, fix, ride.startedAt, restarted)
    if (added.log === log) continue
    // A dropped jump isn't a reading used: what was missed is still to be marked.
    if (added.log.last !== log.last) restarted = false
    log = added.log
    if (added.point) points.push(added.point)
  }
  return { log, points, restarted, over: null }
}

/**
 * Whether the ride is over although the recorder didn't say so: after a day, or because it has been
 * off, or without a reading, for 3 hours. While it runs, it decides about a rest itself.
 */
export function phoneRideOver(
  log: RideLog,
  startedAt: number,
  now: number,
  recorderRuns: boolean,
): { endedAt: number; endedBy: EndedBy } | null {
  const { rest, last } = log
  if (now - startedAt >= RIDE_RULES.dayMs)
    return { endedAt: rest?.from ?? startedAt + RIDE_RULES.dayMs, endedBy: 'day' }
  if (rest)
    return !recorderRuns && now - rest.since >= RIDE_RULES.quietMs
      ? { endedAt: rest.from, endedBy: 'standing' }
      : null
  return last && now - last.t >= RIDE_RULES.quietMs
    ? { endedAt: last.t, endedBy: 'no_readings' }
    : null
}

/** It ended without the rider in RoadKin, but there is something to choose before it is saved. */
export const asksFirst = (log: RideLog, endedBy: EndedBy) =>
  endedBy === 'rider' || longStops(log).length > 0

/** Reads everything the recorder has written since `from`; its last lines come once it has stopped. */
export async function readOn(recorder: PhoneRecorder, from: number) {
  let text = ''
  let next = from
  for (;;) {
    const answer = await recorder.read(next)
    text += answer.text
    if (answer.next === next) return { text, next, running: answer.running }
    next = answer.next
  }
}
