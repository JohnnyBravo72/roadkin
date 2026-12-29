import type { Signal, TestEvent, TestSession } from './session'
import { clock, duration, km } from './format'
import { analyseTrack, TRACK_RULES, type Span, type TrackSummary } from './track'

export { clock, duration, km }

/**
 * The recording test's report (M8 task 1): times, gaps and distances, never a position, as the
 * project owner chose (10 Dec 2026). In English: the test page is a tool for the team, like the
 * style check page, not app UI.
 */

/**
 * The stretches the page was hidden (screen locked, another app), from its events. A page the phone
 * closed while hidden never says it is in front again: Resume ends that stretch.
 */
export function hiddenSpans(events: readonly TestEvent[], end: number): Span[] {
  const spans: Span[] = []
  let from: number | null = null
  for (const e of events) {
    if (e.kind === 'hidden' && from === null) from = e.t
    else if ((e.kind === 'visible' || e.kind === 'resumed') && from !== null) {
      spans.push({ from, to: e.t })
      from = null
    }
  }
  if (from !== null) spans.push({ from, to: end })
  return spans
}

/** Below this much of the time on screen, a run can't judge the recording (project owner, 29 Dec 2026). */
export const MIN_ON_SCREEN = 0.8

/** The part of the run with the page in front, from 0 to 1. */
export function onScreenShare(run: Span, hidden: readonly Span[]): number {
  const total = run.to - run.from
  if (total <= 0) return 1
  return 1 - hidden.reduce((sum, h) => sum + overlap(run, h), 0) / total
}

/** Rounded down, so 79.9 % never reads as the 80 % it takes. */
function percent(share: number): string {
  return share > 0 && share < 0.01 ? 'under 1 %' : `${Math.floor(share * 100 + 1e-9)} %`
}

function overlap(a: Span, b: Span): number {
  return Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from))
}

export interface GapCheck extends Span {
  /** The part of the gap with the page in front: the screen on. */
  visibleMs: number
}

/** Each gap, with how much of it the page was in front. Over a minute of that fails check 1. */
export function checkGaps(gaps: readonly Span[], hidden: readonly Span[]): GapCheck[] {
  return gaps.map((gap) => {
    const hiddenMs = hidden.reduce((sum, h) => sum + overlap(gap, h), 0)
    return { ...gap, visibleMs: gap.to - gap.from - hiddenMs }
  })
}

/** The difference to the reference app in per cent, or null without a reference. */
export function referenceDiff(distanceM: number, referenceKm: number | null): number | null {
  if (referenceKm === null || !(referenceKm > 0)) return null
  return ((distanceM / 1000 - referenceKm) / referenceKm) * 100
}

/** "12,4" or "12.4" km as typed; null when empty or not a number. */
export function parseKm(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'))
  return text.trim() && Number.isFinite(value) && value > 0 ? value : null
}

const EVENT_TEXT: Partial<Record<TestEvent['kind'], string>> = {
  started: 'recording started',
  stopped: 'recording stopped',
  resumed: 'recording resumed',
  reopened: 'page opened again: it had been left, closed or reloaded',
  hidden: 'page hidden (screen locked, or another app in front)',
  visible: 'page in front again',
  offline: 'network lost',
  online: 'network back',
  wakeLockOn: 'screen kept on',
  wakeLockOff: 'screen no longer kept on',
  wakeLockUnavailable: 'screen could not be kept on',
  gpsError: 'GPS error',
}

function signalLine(s: Signal): string {
  const late = s.sent - s.due
  const parts = [clock(s.due)]
  parts.push(late > 30_000 ? `sent ${duration(late)} late at ${clock(s.sent)}` : 'sent on time')
  parts.push(s.answeredAfterMs === null ? `no answer${s.error ? ` (${s.error})` : ''}` : 'answered')
  if (s.missedBefore) parts.push(`${s.missedBefore} missed before it`)
  parts.push(s.visible ? 'page in front' : 'page hidden')
  if (!s.online) parts.push('offline')
  return `  ${parts.join(' · ')}`
}

export interface Report {
  summary: TrackSummary
  gaps: GapCheck[]
  screenOnGaps: GapCheck[]
  /** The part of the run with the page in front, from 0 to 1. */
  onScreen: number
  diff: number | null
  text: string
}

/** Everything the drive's report says, worked out from the saved run. */
export function buildReport(
  session: TestSession,
  referenceKm: number | null,
  now = Date.now(),
): Report {
  const end = session.stoppedAt ?? now
  const summary = analyseTrack(session.fixes)
  const hidden = hiddenSpans(session.events, end)
  const onScreen = onScreenShare({ from: session.startedAt, to: end }, hidden)
  const tooLittle =
    onScreen < MIN_ON_SCREEN
      ? `Not enough time on screen to judge (${percent(onScreen)}, at least ${percent(MIN_ON_SCREEN)} needed)`
      : null
  const gaps = checkGaps(summary.gaps, hidden)
  const screenOnGaps = gaps.filter((g) => g.visibleMs > TRACK_RULES.gapMs)
  const diff = referenceDiff(summary.distanceM, referenceKm)
  const signals = session.signals
  const answered = signals.filter((s) => s.answeredAfterMs !== null).length
  const missed = signals.reduce((sum, s) => sum + s.missedBefore, 0)
  const noted = session.events.filter((e) =>
    ['hidden', 'offline', 'wakeLockOff', 'wakeLockUnavailable', 'reopened', 'gpsError'].includes(
      e.kind,
    ),
  ).length

  const lines = [
    `RoadKin recording test · ${session.app}`,
    `Phone: ${session.device}`,
    `Started ${clock(session.startedAt)}${session.stoppedAt ? ` · stopped ${clock(session.stoppedAt)}` : ' · still recording'} · ${duration(end - session.startedAt)}`,
    `RoadKin on screen: ${percent(onScreen)} of the time`,
    `Readings: ${summary.readings} (used ${summary.used}, too inaccurate ${summary.inaccurate}, jumps ${summary.jumps})`,
    `Distance: ${km(summary.distanceM)} km (every reading joined: ${km(summary.rawDistanceM)} km)`,
    // What the gaps cost (drive 2): their km are straight lines, never the road.
    `Across gaps, as straight lines: ${km(summary.acrossGapsM)} km`,
    diff === null
      ? 'Reference app: not entered'
      : `Reference app: ${referenceKm!.toFixed(2)} km, RoadKin ${diff >= 0 ? '+' : ''}${diff.toFixed(1)} %`,
    `Moving ${duration(summary.movingMs)} · auto-paused ${duration(summary.pausedMs)}`,
    `Stops of 2 min or more: ${summary.stops.length}`,
    ...summary.stops.map((s) => `  ${clock(s.from)}–${clock(s.to)} (${duration(s.to - s.from)})`),
    `Gaps over 1 min without a reading: ${gaps.length}`,
    ...gaps.map(
      (g) =>
        `  ${clock(g.from)}–${clock(g.to)} (${duration(g.to - g.from)})${g.visibleMs > TRACK_RULES.gapMs ? `, ${duration(g.visibleMs)} of it with the page in front` : ', page hidden'}`,
    ),
    '',
    `Check 1, no gap over 1 min with the page in front: ${tooLittle ?? (screenOnGaps.length ? `FAIL (${screenOnGaps.length})` : 'PASS')}`,
    `Check 2, distance within 5 % of the reference app: ${tooLittle ?? (diff === null ? 'enter the reference km' : Math.abs(diff) <= 5 ? 'PASS' : 'FAIL')}`,
    `Check 3, the page noted each time it stopped: ${noted} noted, listed below`,
    '',
    'Page events:',
    ...session.events.map(
      (e) => `  ${clock(e.t)} ${EVENT_TEXT[e.kind] ?? e.kind}${e.detail ? ` (${e.detail})` : ''}`,
    ),
    '',
    `"Still recording" signals, every 5 min: ${signals.length} sent, ${answered} answered, ${missed} missed while the page couldn't send`,
    ...signals.map(signalLine),
  ]
  return { summary, gaps, screenOnGaps, onScreen, diff, text: lines.join('\n') }
}
