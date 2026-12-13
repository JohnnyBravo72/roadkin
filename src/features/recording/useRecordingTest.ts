import { useCallback, useEffect, useRef, useState } from 'react'
import { holdUpdatePrompt } from '../../pwa/updateHold'
import {
  clearSession,
  loadSession,
  saveSession,
  SIGNAL_EVERY_MS,
  type Signal,
  type TestEventKind,
  type TestSession,
} from './session'

/** "iPhone · installed app": what the report needs to tell the phones apart, nothing more. */
export function describeDevice(): string {
  const ua = navigator.userAgent
  const kind = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : 'Other'
  const installed =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  return `${kind} · ${installed ? 'installed app' : 'browser tab'}`
}

function appVersion(): string {
  return __APP_BUILD__ ? `${__APP_VERSION__} · ${__APP_BUILD__}` : __APP_VERSION__
}

/** The "still recording" call: a small request to Supabase that carries nothing (D64). */
async function sendSignal(): Promise<Pick<Signal, 'answeredAfterMs' | 'error'>> {
  const started = Date.now()
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), 20_000)
  try {
    const answer = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/health`, {
      headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '' },
      cache: 'no-store',
      signal: abort.signal,
    })
    if (!answer.ok) return { answeredAfterMs: null, error: `HTTP ${answer.status}` }
    return { answeredAfterMs: Date.now() - started }
  } catch {
    return { answeredAfterMs: null, error: abort.signal.aborted ? 'no answer in 20 s' : 'network' }
  } finally {
    clearTimeout(timer)
  }
}

/** How many signals were due by `now`, and how many of those the run already accounted for. */
export function signalsDue(session: TestSession, now: number): { due: number; covered: number } {
  const due = Math.floor((now - session.startedAt) / SIGNAL_EVERY_MS)
  const covered = session.signals.reduce((sum, s) => sum + 1 + s.missedBefore, 0)
  return { due, covered }
}

export interface RecordingTest {
  session: TestSession | null
  /** GPS is being watched right now. */
  recording: boolean
  screenKeptOn: boolean
  online: boolean
  /** The GPS can't be used (permission refused, or no GPS). */
  gpsBlocked: boolean
  start: () => void
  resume: () => void
  stop: () => void
  clear: () => void
}

/**
 * The recording test page's recorder (M8 task 1): GPS with the screen kept on, every page event,
 * and a "still recording" signal every 5 minutes. The run is saved on the phone as it goes, so a
 * closed or reloaded page says so when it is opened again.
 */
export function useRecordingTest(): RecordingTest {
  const [session, setSession] = useState<TestSession | null>(() => loadSession())
  const [recording, setRecording] = useState(false)
  const [screenKeptOn, setScreenKeptOn] = useState(false)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [gpsBlocked, setGpsBlocked] = useState(false)
  const ref = useRef(session)
  const watchId = useRef<number | null>(null)
  const wakeLock = useRef<WakeLockSentinel | null>(null)
  const lastSave = useRef(0)
  const sending = useRef(false)
  const reopenNoted = useRef(false)

  const commit = useCallback((next: TestSession, save = true) => {
    ref.current = next
    setSession(next)
    if (save) {
      lastSave.current = Date.now()
      saveSession(next)
    }
  }, [])

  const note = useCallback(
    (kind: TestEventKind, detail?: string) => {
      const current = ref.current
      if (!current) return
      commit({ ...current, events: [...current.events, { t: Date.now(), kind, detail }] })
    },
    [commit],
  )

  const keepScreenOn = useCallback(async () => {
    if (!('wakeLock' in navigator)) {
      note('wakeLockUnavailable', 'not supported')
      return
    }
    try {
      const sentinel = await navigator.wakeLock.request('screen')
      wakeLock.current = sentinel
      setScreenKeptOn(true)
      note('wakeLockOn')
      sentinel.addEventListener('release', () => {
        if (wakeLock.current !== sentinel) return
        wakeLock.current = null
        setScreenKeptOn(false)
        note('wakeLockOff')
      })
    } catch (error) {
      note('wakeLockUnavailable', error instanceof Error ? error.name : 'refused')
    }
  }, [note])

  const letScreenGo = useCallback(() => {
    const sentinel = wakeLock.current
    wakeLock.current = null
    setScreenKeptOn(false)
    void sentinel?.release().catch(() => {})
  }, [])

  const checkSignal = useCallback(async () => {
    const current = ref.current
    if (!current || current.stoppedAt !== null || sending.current) return
    const now = Date.now()
    const { due, covered } = signalsDue(current, now)
    if (due <= covered) return
    sending.current = true
    const visible = document.visibilityState !== 'hidden'
    const isOnline = navigator.onLine
    const answer = await sendSignal()
    sending.current = false
    const latest = ref.current
    if (!latest || latest.startedAt !== current.startedAt) return
    const signal: Signal = {
      due: current.startedAt + due * SIGNAL_EVERY_MS,
      sent: now,
      missedBefore: due - covered - 1,
      visible,
      online: isOnline,
      ...answer,
    }
    commit({ ...latest, signals: [...latest.signals, signal] })
  }, [commit])

  const begin = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGpsBlocked(true)
      note('gpsError', 'no GPS')
      return
    }
    watchId.current = navigator.geolocation.watchPosition(
      (position) => {
        const current = ref.current
        if (!current) return
        setGpsBlocked(false)
        const fix = {
          t: Date.now(),
          lat: position.coords.latitude,
          lon: position.coords.longitude,
          acc: Math.round(position.coords.accuracy),
        }
        // Saved every 5 s, not on every reading: localStorage writes are slow on a phone.
        commit({ ...current, fixes: [...current.fixes, fix] }, Date.now() - lastSave.current > 5000)
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) setGpsBlocked(true)
        const detail =
          error.code === error.PERMISSION_DENIED
            ? 'permission refused'
            : error.code === error.TIMEOUT
              ? 'no reading in 30 s'
              : 'position unavailable'
        const last = ref.current?.events.at(-1)
        // One line per kind of error and minute, not one a second.
        if (last?.kind === 'gpsError' && last.detail === detail && Date.now() - last.t < 60_000)
          return
        note('gpsError', detail)
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
    )
    setRecording(true)
    void keepScreenOn()
  }, [commit, keepScreenOn, note])

  const end = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current)
    watchId.current = null
    setRecording(false)
    letScreenGo()
  }, [letScreenGo])

  // A run left unfinished (the page was left, closed or reloaded): say so once, then wait for
  // Resume or Stop.
  useEffect(() => {
    const current = ref.current
    if (current && current.stoppedAt === null && !reopenNoted.current) {
      reopenNoted.current = true
      note('reopened')
    }
    return () => {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current)
      void wakeLock.current?.release().catch(() => {})
      wakeLock.current = null
      if (ref.current) saveSession(ref.current)
    }
  }, [note])

  // Page events, while a run is open.
  useEffect(() => {
    function onVisibility() {
      if (!ref.current || ref.current.stoppedAt !== null) return
      const hidden = document.visibilityState === 'hidden'
      note(hidden ? 'hidden' : 'visible')
      if (!hidden && watchId.current !== null) {
        // The screen lock released the wake lock: ask again, and send a signal that fell due.
        if (!wakeLock.current) void keepScreenOn()
        void checkSignal()
      }
    }
    function onOnline() {
      setOnline(true)
      if (ref.current?.stoppedAt === null) note('online')
    }
    function onOffline() {
      setOnline(false)
      if (ref.current?.stoppedAt === null) note('offline')
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [checkSignal, keepScreenOn, note])

  // While a run is open (recording, or waiting for Resume), the "new version" card waits: a Reload
  // in the middle of a drive would break the run, and a passenger might tap it.
  const runOpen = session !== null && session.stoppedAt === null
  useEffect(() => (runOpen ? holdUpdatePrompt() : undefined), [runOpen])

  // The 5-minute signal, checked every 10 s while recording.
  useEffect(() => {
    if (!recording) return
    const timer = setInterval(() => void checkSignal(), 10_000)
    return () => clearInterval(timer)
  }, [recording, checkSignal])

  const start = useCallback(() => {
    const now = Date.now()
    commit({
      version: 1,
      startedAt: now,
      stoppedAt: null,
      app: appVersion(),
      device: describeDevice(),
      fixes: [],
      events: [{ t: now, kind: 'started' }],
      signals: [],
    })
    begin()
  }, [begin, commit])

  const resume = useCallback(() => {
    note('resumed')
    begin()
  }, [begin, note])

  const stop = useCallback(() => {
    end()
    const current = ref.current
    if (!current) return
    const now = Date.now()
    commit({
      ...current,
      stoppedAt: now,
      events: [...current.events, { t: now, kind: 'stopped' }],
    })
  }, [commit, end])

  const clear = useCallback(() => {
    end()
    clearSession()
    ref.current = null
    setSession(null)
  }, [end])

  return { session, recording, screenKeptOn, online, gpsBlocked, start, resume, stop, clear }
}
