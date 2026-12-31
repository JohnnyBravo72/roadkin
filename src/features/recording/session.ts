import type { Fix } from './track'

/**
 * One run of the recording test page (M8 task 1): the readings, what happened to the page, and
 * the "still recording" signals. Kept on the phone only (localStorage) and deleted with Clear;
 * the report built from it has times, gaps and distances, never a position.
 */
export interface TestSession {
  version: 1
  /** Recorded by the Android app: its readings are in the app's own file, not here. */
  native?: true
  startedAt: number
  stoppedAt: number | null
  /** The app's version and build, as Settings › About shows them. */
  app: string
  /** "iPhone · installed app" and the like: never anything that identifies the phone. */
  device: string
  fixes: Fix[]
  events: TestEvent[]
  /** The Android app's only. */
  gps?: GpsCheck[]
  signals: Signal[]
}

export type TestEventKind =
  | 'started'
  | 'stopped'
  | 'resumed'
  /** The page was opened again while a recording was unfinished: it had been closed or reloaded. */
  | 'reopened'
  /** The screen locked, another app or tab came to the front. */
  | 'hidden'
  | 'visible'
  | 'offline'
  | 'online'
  | 'wakeLockOn'
  | 'wakeLockOff'
  | 'wakeLockUnavailable'
  | 'gpsError'
  // From the Android app's recorder (phoneRecorder.ts):
  | 'recorderStarted'
  | 'recorderStopped'
  | 'recorderRefused'
  /** An hour without moving: it ended the run itself. */
  | 'stoodStill'
  // Only in a ride (rest.ts):
  | 'resting'
  | 'moved'
  | 'movingOn'
  | 'keepOn'
  | 'endedByRider'
  | 'screenOff'
  | 'screenOn'
  | 'gpsOff'
  | 'gpsOn'
  | 'battery'
  | 'batterySaver'
  /** Android's rule for location while battery saver is on, by its number (phoneReport.ts). */
  | 'locationRule'
  | 'batteryLimits'
  /** Android's deepest sleep (Doze), on or off. */
  | 'deepSleep'

/** How the phone's GPS was doing, every 10 s, from the Android app's recorder. No position. */
export interface GpsCheck {
  t: number
  /** The phone says its GPS is on. */
  on: boolean
  inView: number
  used: number
  /** The strongest satellite, dB-Hz: under about 25 is weak, 40 and more is open sky. */
  strongest: number
  /** Seconds since the phone last told of its satellites, -1 for never. */
  statusAgeS: number
  /** Seconds since Android itself last had a GPS position, -1 for never. */
  androidAgeS: number
  /** Seconds since the recorder got a reading. */
  readingAgeS: number
}

export interface TestEvent {
  t: number
  kind: TestEventKind
  detail?: string
}

/** A "still recording" call (D64, D67): every 5 minutes, carrying nothing. */
export interface Signal {
  /** When it should have gone. */
  due: number
  /** When it went: later than due when the page was asleep. */
  sent: number
  /** How long the answer took, or null without one. */
  answeredAfterMs: number | null
  /** Signals that should have gone before this one, while the page couldn't send. */
  missedBefore: number
  visible: boolean
  online: boolean
  error?: string
}

export const SIGNAL_EVERY_MS = 5 * 60_000
export const TEST_STORAGE_KEY = 'roadkin.recordingTest'

/** The saved run, or null; anything unreadable counts as none. */
export function loadSession(storage: Storage = localStorage): TestSession | null {
  try {
    const raw = storage.getItem(TEST_STORAGE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<TestSession>
    if (value.version !== 1 || typeof value.startedAt !== 'number') return null
    return value as TestSession
  } catch {
    return null
  }
}

export function saveSession(session: TestSession, storage: Storage = localStorage): void {
  try {
    storage.setItem(TEST_STORAGE_KEY, JSON.stringify(session))
  } catch {
    // Storage full or blocked: the run goes on in memory.
  }
}

export function clearSession(storage: Storage = localStorage): void {
  storage.removeItem(TEST_STORAGE_KEY)
}
