import { nativeBridge } from '../../lib/nativeApp'
import type { GpsCheck, TestEvent, TestEventKind } from './session'
import type { Fix } from './track'

/**
 * The Android app's own recorder (docs/NATIVE_APP_PLAN.md, N3): it records in the background, also
 * with the phone locked, into a file on the phone. This is the page's side of it.
 * The other side: android/app/src/main/java/lv/roadkin/app/PhoneRecorderPlugin.java.
 */
export interface RecorderLines {
  running: boolean
  /** Whole lines, from the place asked for. */
  text: string
  /** Where the next read starts. */
  next: number
}

export interface PhoneRecorder {
  /**
   * Rejects with `code`: denied (no location permission), gpsOff, busy (another recording runs),
   * refused, file. `quietly`: never asks for a permission. `stillMinutes`: after how long without
   * moving a ride rests, and the recording test ends. `rest`: it was resting when it was shut down; `heard`: its last reading.
   */
  start: (options: {
    resume: boolean
    quietly?: boolean
    stillMinutes?: number
    rest?: { since: number; heard: number; lat: number; lon: number }
  }) => Promise<unknown>
  stop: () => Promise<unknown>
  /** The rider said "Keep recording": no more resting, and standing still is counted from now. */
  keepGoing: () => Promise<unknown>
  read: (from: number) => Promise<RecorderLines>
  clear: () => Promise<unknown>
  /** Deletes the readings of every ride but these, and stops a recording that isn't one of them. */
  tidy: (keep: string[]) => Promise<unknown>
  /** Battery saver is on, and this phone then stops GPS once the screen is off. */
  saverStops: () => Promise<boolean>
  /** Opens the phone's own battery saver page. */
  openSaver: () => Promise<unknown>
}

/**
 * The recorder of the Android app, or null in a browser. Each ride has a file of its own on the
 * phone; without `ride` it is the recording test's.
 */
export function phoneRecorder(ride?: string): PhoneRecorder | null {
  const bridge = nativeBridge()
  if (!bridge) return null
  const call = (method: string, options?: object) =>
    bridge.nativePromise('PhoneRecorder', method, ride ? { ...options, ride } : options)
  return {
    start: (options) => call('start', options),
    stop: () => call('stop'),
    keepGoing: () => call('keepGoing'),
    read: (from) => call('read', { from }) as Promise<RecorderLines>,
    clear: () => call('clear'),
    tidy: (keep) => call('tidy', { keep }),
    saverStops: async () => ((await call('saver')) as { stops: boolean }).stops,
    openSaver: () => call('openSaver'),
  }
}

/** The recorder's words for what happened, and the page's. */
const EVENTS: Record<string, TestEventKind> = {
  started: 'recorderStarted',
  stopped: 'recorderStopped',
  refused: 'recorderRefused',
  stoodStill: 'stoodStill',
  resting: 'resting',
  moved: 'moved',
  movingOn: 'movingOn',
  keepOn: 'keepOn',
  endedByRider: 'endedByRider',
  screenOff: 'screenOff',
  screenOn: 'screenOn',
  gpsOff: 'gpsOff',
  gpsOn: 'gpsOn',
  battery: 'battery',
  batterySaver: 'batterySaver',
  locationRule: 'locationRule',
  batteryLimits: 'batteryLimits',
  deepSleep: 'deepSleep',
}

/**
 * Reads the recorder's lines: "P,time,lat,lon,accuracy", "E,time,kind[,detail]" and "G,time,…",
 * how the GPS was doing (RecorderService.java, gps()).
 */
export function parseLines(text: string): {
  fixes: Fix[]
  events: TestEvent[]
  gps: GpsCheck[]
} {
  const fixes: Fix[] = []
  const events: TestEvent[] = []
  const gps: GpsCheck[] = []
  for (const line of text.split('\n')) {
    const [type, time, a = '', b, c] = line.split(',')
    const t = Number(time)
    if (!time || !Number.isFinite(t)) continue
    if (type === 'P') {
      const fix = { t, lat: Number(a), lon: Number(b), acc: Number(c) }
      if (Object.values(fix).every(Number.isFinite)) fixes.push(fix)
    } else if (type === 'G') {
      const [on, inView, used, strongest, statusAgeS, androidAgeS, , readingAgeS] = line
        .split(',')
        .slice(2)
        .map(Number)
      const check = { inView, used, strongest, statusAgeS, androidAgeS, readingAgeS }
      if (Object.values(check).every(Number.isFinite)) gps.push({ t, on: on === 1, ...check })
    } else if (type === 'E' && EVENTS[a]) {
      events.push(b === undefined ? { t, kind: EVENTS[a] } : { t, kind: EVENTS[a], detail: b })
    }
  }
  return { fixes, events, gps }
}
