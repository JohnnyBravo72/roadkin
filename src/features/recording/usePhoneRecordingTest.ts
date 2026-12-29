import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { parseLines, phoneRecorder } from './phoneRecorder'
import {
  clearSession,
  loadSession,
  saveSession,
  type GpsCheck,
  type TestEvent,
  type TestEventKind,
  type TestSession,
} from './session'
import type { Fix } from './track'
import { appVersion, type RecordingTest } from './useRecordingTest'

/** How often the page asks for new readings while it is in front. */
const READ_EVERY_MS = 2000
/** Android starts the recorder a moment after it is asked to: until then it isn't "interrupted". */
const STARTING_MS = 5000

interface Lines {
  fixes: Fix[]
  events: TestEvent[]
  gps: GpsCheck[]
  next: number
}
const NO_LINES: Lines = { fixes: [], events: [], gps: [], next: 0 }

/**
 * The recording test in the Android app (N3): the app's own recorder writes every reading, also with
 * the phone locked or this page closed. The page only starts and stops it, and reads what it wrote.
 * Kept in the page's storage: when the run started and stopped, never its readings.
 */
export function usePhoneRecordingTest(): RecordingTest {
  const [recorder] = useState(phoneRecorder)
  const [run, setRun] = useState<TestSession | null>(() => loadSession())
  const [lines, setLines] = useState<Lines>(NO_LINES)
  const [recording, setRecording] = useState(false)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [problem, setProblem] = useState<string | null>(null)
  const runRef = useRef(run)
  const linesRef = useRef(lines)
  const askedAt = useRef(0)
  const stopping = useRef(false)
  const reading = useRef<Promise<boolean> | null>(null)

  const commit = useCallback((next: TestSession) => {
    runRef.current = next
    setRun(next)
    saveSession(next)
  }, [])

  const note = useCallback(
    (kind: TestEventKind) => {
      const current = runRef.current
      if (!current || current.stoppedAt !== null) return
      commit({ ...current, events: [...current.events, { t: Date.now(), kind }] })
    },
    [commit],
  )

  /** Everything written since the last time; answers whether the recorder still runs. */
  const read = useCallback((): Promise<boolean> => {
    async function readAll(): Promise<boolean> {
      if (!recorder) return false
      let running: boolean
      const before = linesRef.current
      let all = before
      for (;;) {
        const answer = await recorder.read(all.next)
        running = answer.running
        if (answer.next === all.next) break
        const { fixes, events, gps } = parseLines(answer.text)
        all = {
          fixes: [...all.fixes, ...fixes],
          events: [...all.events, ...events],
          gps: [...all.gps, ...gps],
          next: answer.next,
        }
      }
      // Cleared meanwhile: what was read belongs to nothing any more.
      if (linesRef.current !== before) return running
      if (all !== before) {
        linesRef.current = all
        setLines(all)
      }
      return running
    }
    reading.current ??= readAll().finally(() => {
      reading.current = null
    })
    return reading.current
  }, [recorder])

  const check = useCallback(async () => {
    const current = runRef.current
    if (!current) return
    let running: boolean
    try {
      running = await read()
    } catch {
      return // The next check, two seconds on, asks again.
    }
    const latest = runRef.current
    if (!latest || latest.stoppedAt !== null) return
    const last = linesRef.current.events.at(-1)
    const refused = last?.kind === 'recorderRefused'
    if (stopping.current) return
    if (!running && !refused && Date.now() - askedAt.current < STARTING_MS) return
    setRecording(running)
    // An hour without moving: the recorder ended the run itself.
    const still = linesRef.current.events.findLast((e) => e.kind === 'stoodStill')
    if (!running && still && still.t > askedAt.current) commit({ ...latest, stoppedAt: still.t })
  }, [commit, read])

  // Opened: read the whole recording again (also a stopped one, for its report), then follow it
  // while the page is in front. Hidden, the page does nothing: the recorder doesn't need it.
  useEffect(() => {
    void check()
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden' && runRef.current?.stoppedAt === null) void check()
    }, READ_EVERY_MS)
    function onVisibility() {
      const hidden = document.visibilityState === 'hidden'
      note(hidden ? 'hidden' : 'visible')
      if (!hidden) void check()
    }
    const onNetwork = () => setOnline(navigator.onLine)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', onNetwork)
    window.addEventListener('offline', onNetwork)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('online', onNetwork)
      window.removeEventListener('offline', onNetwork)
    }
  }, [check, note])

  const begin = useCallback(
    async (resume: boolean) => {
      setProblem(null)
      try {
        await recorder?.start({ resume })
      } catch (error) {
        setProblem((error as { code?: string }).code ?? 'refused')
        return false
      }
      askedAt.current = Date.now()
      setRecording(true)
      return true
    },
    [recorder],
  )

  const start = useCallback(async () => {
    if (!(await begin(false))) return
    linesRef.current = { ...NO_LINES }
    setLines(NO_LINES)
    commit({
      version: 1,
      native: true,
      startedAt: Date.now(),
      stoppedAt: null,
      app: appVersion(),
      device: 'Android app',
      fixes: [],
      events: [],
      signals: [],
    })
  }, [begin, commit])

  const resume = useCallback(async () => {
    if (await begin(true)) note('resumed')
  }, [begin, note])

  const stop = useCallback(async () => {
    const now = Date.now()
    stopping.current = true
    await recorder?.stop()
    // Its last lines come a moment after it is told to stop.
    for (let tries = 0; tries < 10 && (await read().catch(() => false)); tries++)
      await new Promise((resolve) => setTimeout(resolve, 200))
    await read().catch(() => false)
    if (runRef.current) commit({ ...runRef.current, stoppedAt: now })
    // Only now: before, a run without a recorder would show as stopped by the phone.
    setRecording(false)
    stopping.current = false
  }, [commit, read, recorder])

  const clear = useCallback(async () => {
    try {
      await recorder?.clear()
    } catch {
      setProblem('file')
      return
    }
    clearSession()
    runRef.current = null
    linesRef.current = { ...NO_LINES }
    setRun(null)
    setLines(NO_LINES)
    setRecording(false)
  }, [recorder])

  const session = useMemo(
    () =>
      run && {
        ...run,
        fixes: lines.fixes,
        gps: lines.gps,
        events: [...run.events, ...lines.events].sort((a, b) => a.t - b.t),
      },
    [run, lines],
  )

  return {
    session,
    recording,
    screenKeptOn: false,
    online,
    gpsBlocked: problem === 'denied',
    problem: problem === 'denied' ? null : problem,
    start: () => void start(),
    resume: () => void resume(),
    stop: () => void stop(),
    clear: () => void clear(),
  }
}
