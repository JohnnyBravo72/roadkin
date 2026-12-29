import type { TestEvent, TestEventKind } from './session'
import type { Fix } from './track'

/**
 * The Android app's own recorder (docs/NATIVE_APP_PLAN.md, N3): it records in the background, also
 * with the phone locked, into a file on the phone. This is the page's side of it. The app puts
 * `Capacitor` on the window; on the web there is none, and nothing of it is in the bundle.
 * The other side: android/app/src/main/java/lv/roadkin/app/PhoneRecorderPlugin.java.
 */
interface NativeBridge {
  isNativePlatform: () => boolean
  nativePromise: (plugin: string, method: string, options?: object) => Promise<unknown>
}

export interface RecorderLines {
  running: boolean
  /** Whole lines, from the place asked for. */
  text: string
  /** Where the next read starts. */
  next: number
}

export interface PhoneRecorder {
  /** Rejects with `code`: denied (no location permission), gpsOff, refused, file. */
  start: (options: { resume: boolean }) => Promise<unknown>
  stop: () => Promise<unknown>
  read: (from: number) => Promise<RecorderLines>
  clear: () => Promise<unknown>
}

/** The recorder of the Android app, or null in a browser. */
export function phoneRecorder(): PhoneRecorder | null {
  const bridge = (window as { Capacitor?: NativeBridge }).Capacitor
  if (!bridge?.isNativePlatform()) return null
  const call = (method: string, options?: object) =>
    bridge.nativePromise('PhoneRecorder', method, options)
  return {
    start: (options) => call('start', options),
    stop: () => call('stop'),
    read: (from) => call('read', { from }) as Promise<RecorderLines>,
    clear: () => call('clear'),
  }
}

/** The recorder's words for what happened, and the page's. */
const EVENTS: Record<string, TestEventKind> = {
  started: 'recorderStarted',
  stopped: 'recorderStopped',
  refused: 'recorderRefused',
  stoodStill: 'stoodStill',
  screenOff: 'screenOff',
  screenOn: 'screenOn',
  gpsOff: 'gpsOff',
  gpsOn: 'gpsOn',
  battery: 'battery',
  batterySaver: 'batterySaver',
  locationRule: 'locationRule',
  batteryLimits: 'batteryLimits',
}

/** Reads the recorder's lines ("P,time,lat,lon,accuracy" and "E,time,kind[,detail]"). */
export function parseLines(text: string): { fixes: Fix[]; events: TestEvent[] } {
  const fixes: Fix[] = []
  const events: TestEvent[] = []
  for (const line of text.split('\n')) {
    const [type, time, a = '', b, c] = line.split(',')
    const t = Number(time)
    if (!time || !Number.isFinite(t)) continue
    if (type === 'P') {
      const fix = { t, lat: Number(a), lon: Number(b), acc: Number(c) }
      if (Object.values(fix).every(Number.isFinite)) fixes.push(fix)
    } else if (type === 'E' && EVENTS[a]) {
      events.push(b === undefined ? { t, kind: EVENTS[a] } : { t, kind: EVENTS[a], detail: b })
    }
  }
  return { fixes, events }
}
