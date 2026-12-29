import type { GpsCheck, TestSession } from './session'
import { distanceM, type Span } from './track'

/**
 * Why a gap (N3): weak GPS, a GPS the phone paused, positions Android kept to itself, or a recorder
 * that was asleep. Worked out from what the recorder noted every 10 s (RecorderService.java, gps()).
 * It says how far apart the gap's ends are, never where.
 */

/** The recorder notes every 10 s: a silence longer than this means it wasn't running itself. */
const ASLEEP_MS = 45_000
/** About once a second while the GPS works: older than this, the phone has stopped it. */
const STATUS_OLD_S = 8
/** A position needs four satellites. */
const ENOUGH = 4
/** Its ends closer than this: standing still, GPS jitter included. */
const STILL_M = 50

const range = (values: number[]) => {
  const [low, high] = [Math.min(...values), Math.max(...values)]
  return low === high ? String(low) : `${low}–${high}`
}
const most = (checks: readonly GpsCheck[], is: (check: GpsCheck) => boolean) =>
  checks.filter(is).length * 2 > checks.length

export function explainGap(session: TestSession, gap: Span): string[] {
  const before = session.fixes.findLast((f) => f.t <= gap.from)
  const after = session.fixes.find((f) => f.t >= gap.to)
  const apart = before && after && before !== after ? distanceM(before, after) : null
  const still = apart !== null && apart < STILL_M
  const lines: string[] = []
  if (before && apart !== null)
    lines.push(
      `${Math.round(apart)} m between its ends (${still ? 'standing still, or back at the same place' : 'moved'}); accuracy ${before.acc} m before, ${after!.acc} m after`,
    )
  else if (before) lines.push(`No reading after it; accuracy ${before.acc} m before`)

  // Notes from the first seconds still tell of the time before the gap.
  const all = session.gps ?? []
  const checks = all.filter((c) => c.t > gap.from + 10_000 && c.t < gap.to)
  if (!all.length) return [...lines, 'Likely cause: not known (this version noted nothing on GPS)']

  const times = [gap.from, ...checks.map((c) => c.t), gap.to]
  const silence = Math.max(...times.slice(1).map((t, i) => t - times[i]))
  if (silence > ASLEEP_MS)
    return [
      ...lines,
      `The recorder itself noted nothing for ${Math.round(silence / 1000)} s`,
      'Likely cause: the phone put RoadKin to sleep',
    ]

  const live = checks.filter((c) => c.on && c.statusAgeS >= 0 && c.statusAgeS <= STATUS_OLD_S)
  lines.push(
    `GPS on in ${live.length} of ${checks.length} checks`,
    live.length
      ? `Satellites: ${range(live.map((c) => c.inView))} in view, ${range(live.map((c) => c.used))} used, strongest ${range(live.map((c) => c.strongest))} dB`
      : 'Satellites: the phone told nothing',
  )
  const last = checks.at(-1)!
  lines.push(
    last.androidAgeS < 0
      ? 'Android itself had no GPS position'
      : `Android's own last GPS position: ${last.androidAgeS} s old at the last check, ours ${last.readingAgeS} s`,
  )

  let cause: string
  if (most(checks, (c) => c.androidAgeS >= 0 && c.readingAgeS - c.androidAgeS > 5))
    cause = "Android had positions, but didn't pass them on to RoadKin"
  else if (live.length * 2 <= checks.length)
    cause = `the phone paused its GPS${still ? ' while it stood still' : ''}`
  else if (most(live, (c) => c.used < ENOUGH)) cause = 'weak GPS: too few satellites'
  else cause = 'not clear: GPS was on, with enough satellites'
  return [...lines, `Likely cause: ${cause}`]
}
