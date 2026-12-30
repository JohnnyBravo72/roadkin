import type { PhoneRecorder } from './phoneRecorder'
import { parseLines } from './phoneRecorder'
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
  /** The recorder ended the ride: the rider stood still for as long as they had set. */
  over: { endedAt: number; endedBy: EndedBy } | null
}

/** Counts these lines into the ride, up to its end: `until`, a day, or a long stop. */
export function countLines(
  text: string,
  ride: { log: RideLog; startedAt: number; restarted: boolean; until: number | null },
  earlier: readonly RidePoint[],
): Counted {
  const points: RidePoint[] = []
  let { log, restarted } = ride
  const lastMoment = Math.min(ride.until ?? Infinity, ride.startedAt + RIDE_RULES.dayMs)
  for (const line of text.split('\n')) {
    const { fixes, events } = parseLines(line)
    if (events[0]?.kind === 'recorderStarted') restarted = log.last !== null
    else if (events[0]?.kind === 'stoodStill' && ride.until === null) {
      const endedAt = arrivedAt([...earlier, ...points]) ?? events[0].t
      return { log, points, restarted, over: { endedAt, endedBy: 'standing' } }
    }
    const [fix] = fixes
    if (!fix || fix.t > lastMoment) continue
    const added = addFix(log, fix, ride.startedAt, restarted)
    if (added.log === log) continue
    // A dropped jump isn't a reading used: what was missed is still to be marked.
    if (added.log.last !== log.last) restarted = false
    log = added.log
    if (added.point) points.push(added.point)
  }
  return { log, points, restarted, over: null }
}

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
