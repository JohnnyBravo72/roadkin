import { clock, duration, km } from './format'
import type { TestEvent, TestSession } from './session'
import { analyseTrack, TRACK_RULES, type Span } from './track'

/**
 * The Android app's report (N3): does it record with the phone locked in a pocket? Unlike the web
 * page's, every gap counts, whatever the screen did. Times, gaps and distances, never a position.
 */

/** Less than this with the screen off proves nothing: Android slows apps down only after a while. */
export const MIN_LOCKED_MS = 10 * 60_000

/** The stretches the screen was off. */
export function screenOffSpans(events: readonly TestEvent[], end: number): Span[] {
  const spans: Span[] = []
  let from: number | null = null
  for (const e of events) {
    if (e.kind === 'screenOff') from ??= e.t
    else if (e.kind === 'screenOn' && from !== null) {
      spans.push({ from, to: e.t })
      from = null
    }
  }
  if (from !== null && from < end) spans.push({ from, to: end })
  return spans
}

/**
 * Over a minute without a reading, also from the last one to the end: a recorder the phone stopped
 * leaves no reading after it. The wait for the first one is told apart (firstAfterMs).
 */
export function phoneGaps(session: TestSession, end: number): Span[] {
  const gaps = [...analyseTrack(session.fixes).gaps]
  const last = session.fixes.at(-1)
  if (last && end - last.t > TRACK_RULES.gapMs) gaps.push({ from: last.t, to: end })
  return gaps
}

/** The longest wait between two readings, the later of them with the screen off. */
export function longestWaitMs(session: TestSession, off: readonly Span[]): number {
  return session.fixes.reduce((longest, fix, i) => {
    const before = session.fixes[i - 1]
    if (!before || !off.some((s) => fix.t >= s.from && fix.t <= s.to)) return longest
    return Math.max(longest, fix.t - before.t)
  }, 0)
}

const EVENT_TEXT: Partial<Record<TestEvent['kind'], string>> = {
  recorderStarted: 'recorder started',
  recorderStopped: 'recorder stopped',
  recorderRefused: 'Android refused to start the recorder',
  stoodStill: 'stopped by itself: an hour without moving',
  screenOff: 'screen off',
  screenOn: 'screen on',
  gpsOff: 'GPS turned off in the phone',
  gpsOn: 'GPS turned on',
  battery: 'battery',
  batterySaver: 'battery saver',
  batteryLimits: "Android's battery limits for this app",
  hidden: 'RoadKin left the screen',
  visible: 'RoadKin back on the screen',
  resumed: 'recording resumed by hand',
}

/** "84" or "84 charging", as the recorder writes it. */
function level(event: TestEvent): string {
  const [percent, charging] = (event.detail ?? '?').split(' ')
  return `${percent} %${charging ? ' (charging)' : ''}`
}

const spansMs = (spans: readonly Span[]) => spans.reduce((sum, s) => sum + s.to - s.from, 0)

export function buildPhoneReport(
  session: TestSession,
  referenceKm: number | null,
  now = Date.now(),
): string {
  const end = session.stoppedAt ?? now
  const total = end - session.startedAt
  const summary = analyseTrack(session.fixes)
  const off = screenOffSpans(session.events, end)
  const offMs = spansMs(off)
  const gaps = phoneGaps(session, end)
  const readingsOff = session.fixes.filter((f) =>
    off.some((s) => f.t >= s.from && f.t <= s.to),
  ).length
  const first = session.fixes[0]
  const battery = session.events.filter((e) => e.kind === 'battery')
  const diff = referenceKm ? ((summary.distanceM / 1000 - referenceKm) / referenceKm) * 100 : null

  let locked: string
  if (!first) locked = 'FAIL (no reading at all)'
  else if (gaps.length) locked = `FAIL (${gaps.length} gap${gaps.length > 1 ? 's' : ''} over 1 min)`
  else if (offMs < MIN_LOCKED_MS)
    locked = `Not locked long enough to judge (${duration(offMs)}, at least ${duration(MIN_LOCKED_MS)} needed)`
  else locked = 'PASS'

  const lines = [
    `RoadKin locked-phone test · ${session.app}`,
    `Phone: ${session.device}`,
    `Started ${clock(session.startedAt)}${session.stoppedAt ? ` · stopped ${clock(session.stoppedAt)}` : ' · still recording'} · ${duration(total)}`,
    `Screen off: ${duration(offMs)} of it, longest ${duration(Math.max(0, ...off.map((s) => s.to - s.from)))}`,
    `First reading after ${first ? duration(Math.max(0, first.t - session.startedAt)) : 'none'}`,
    `Readings: ${summary.readings}, of them ${readingsOff} with the screen off (used ${summary.used}, too inaccurate ${summary.inaccurate}, jumps ${summary.jumps})`,
    `Longest wait for a reading with the screen off: ${duration(longestWaitMs(session, off))}`,
    `Distance: ${km(summary.distanceM)} km (every reading joined: ${km(summary.rawDistanceM)} km)`,
    `Across gaps, as straight lines: ${km(summary.acrossGapsM)} km`,
    diff === null
      ? 'Reference: not entered'
      : `Reference: ${referenceKm!.toFixed(2)} km, RoadKin ${diff >= 0 ? '+' : ''}${diff.toFixed(1)} %`,
    `Battery: ${battery.length ? `${level(battery[0])} at the start, ${level(battery.at(-1)!)} at the end` : 'not known'}`,
    `Gaps over 1 min without a reading: ${gaps.length}`,
    ...gaps.map((g) => `  ${clock(g.from)}–${clock(g.to)} (${duration(g.to - g.from)})`),
    '',
    `Check 1, records with the phone locked, no gap over 1 min: ${locked}`,
    `Check 2, distance within 5 % of the reference: ${diff === null ? 'enter the reference km' : Math.abs(diff) <= 5 ? 'PASS' : 'FAIL'}`,
    '',
    'What happened:',
    ...session.events
      // The level every five minutes: only the first and the last, above.
      .filter((e) => e.kind !== 'battery')
      .map(
        (e) => `  ${clock(e.t)} ${EVENT_TEXT[e.kind] ?? e.kind}${e.detail ? ` (${e.detail})` : ''}`,
      ),
  ]
  return lines.join('\n')
}
