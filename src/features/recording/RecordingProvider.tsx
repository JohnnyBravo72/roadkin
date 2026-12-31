import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { paths } from '../../app/paths'
import { discardRide, saveRide, startRide, stillRecording } from '../../lib/api/rides'
import {
  dropRide,
  forgetOldRides,
  forgetRidesOf,
  keepRide,
  keptPoints,
  keptRides,
  rewriteRide,
  type Kept,
} from '../../lib/rideStore'
import { holdUpdatePrompt } from '../../pwa/updateHold'
import { useAuth } from '../auth/authContext'
import { chime } from './chime'
import { phoneRecorder } from './phoneRecorder'
import {
  asksFirst,
  countLines,
  phoneRideOver,
  phoneStart,
  readOn,
  type PhonePlace,
} from './phoneRide'
import {
  RecordingContext,
  type EndedRide,
  type Recording,
  type RecordingState,
} from './recordingContext'
import { recordingSettings } from './recordingSettings'
import { endAt, endRest, longStops, restedMs } from './rest'
import {
  addFix,
  emptyLog,
  finishRide,
  overByItself,
  RIDE_RULES,
  stillRiding,
  type EndedBy,
  type RideLog,
  type RidePoint,
} from './rideLog'

/** "Still recording" (D64), and how soon after one that got no answer (D93). */
const SIGNAL_MS = 5 * 60_000
const SIGNAL_AGAIN_MS = 60_000
/** Kept on the phone this often: writes cost battery. */
const KEEP_MS = 5_000
const TICK_MS = 5_000
/** In the Android app: how often the page reads what the phone recorded, in front and behind. */
const READ_MS = 2_000
const READ_BEHIND_MS = 60_000
/** Android starts the recorder a moment after it is asked to. */
const STARTING_MS = 5_000
const ASK_BEFORE_MS = 2 * 60_000
/** Signing out waits this long for rides to be sent, then asks. */
const SEND_PATIENCE_MS = 15_000

/** A ride as it is kept on the phone. */
interface KeptRide extends Kept {
  bikeId: string | null
  endedBy: EndedBy | null
  log: RideLog
  /** The rider's settings when it started (RK-213). Without moving for so long the ride is over. */
  stopAfterMin: number
  autoPause: boolean
  /** recording, stopped (Save or Discard to choose), waiting (to be sent), refused by the server. */
  phase: 'recording' | 'stopped' | 'waiting' | 'refused'
  /** Recorded by the Android app's own recorder: how far its file is counted. */
  phone?: PhonePlace
}

/** Storage off or full: the ride goes on in memory. */
const quietly = (work: Promise<unknown> | undefined) => void work?.catch(() => {})

/** What the phone recorded for this ride: gone once the ride itself is kept, sent or deleted. */
const clearPhone = (rideId: string) => quietly(phoneRecorder(rideId)?.clear())

/** The phone's files of rides that are kept nowhere any more go too. */
async function tidyPhone(alsoKeep: () => string | undefined) {
  const recorder = phoneRecorder()
  if (!recorder) return
  try {
    const ids = (await keptRides<Kept>()).map((one) => one.id)
    const one = alsoKeep()
    await recorder.tidy(one ? [...ids, one] : ids)
  } catch {
    // No answer from the storage: nothing is deleted on a guess.
  }
}

/**
 * The recorder (M8 task 3; D69, D93). It lives above the screens, so a ride goes on whichever screen
 * is open, and on the phone's storage, so it carries on by itself after a locked screen, a call,
 * another app, a reload or a closed app: nothing to tap. What was missed meanwhile is a gap in the
 * ride (rideLog.ts). Positions stay on the phone until the rider saves the ride.
 *
 * In the Android app the phone's own recorder does the listening, also with the phone locked, into a
 * file of the ride's own (phoneRide.ts). This only starts and stops it, and counts what it wrote.
 */
export function RecordingProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  const riderId = status === 'signedIn' ? (user?.id ?? null) : null
  const navigate = useNavigate()
  const { pathname } = useLocation()
  /** Whose rides were read from the phone. */
  const [readFor, setReadFor] = useState<string | null>(null)
  const [ride, setRide] = useState<KeptRide | null>(null)
  const [others, setOthers] = useState<KeptRide[]>([])
  const [ended, setEnded] = useState<EndedRide | null>(null)
  const [told, setTold] = useState(0)
  const [gpsBlocked, setGpsBlocked] = useState(false)
  const [screenOn, setScreenOn] = useState(false)
  const [phoneProblem, setPhoneProblem] = useState<Recording['phoneProblem']>(null)
  const ready = riderId !== null && readFor === riderId

  // The recorder works on these; the state above is what the screens see of it.
  const current = useRef<KeptRide | null>(null)
  const points = useRef<RidePoint[]>([])
  const unkept = useRef<RidePoint[]>([])
  const keptAt = useRef(0)
  /** The page was hidden or closed since the last reading. */
  const interrupted = useRef(false)
  const signalAt = useRef(0)
  const signalling = useRef(false)
  const sending = useRef<Promise<void> | null>(null)
  /** Whose rides these are: nobody else ever sends or sees them. */
  const rider = useRef<string | null>(null)
  /** This rider is leaving by choice: nothing more is written for them. */
  const leaving = useRef<string | null>(null)
  /** The points of rides the phone's storage refused, until they are sent. */
  const onlyInMemory = useRef(new Map<string, readonly RidePoint[]>())
  const chimed = useRef(false)
  /** The rider has just tapped: the phone may ask for its permissions now, and only now. */
  const mayAsk = useRef(false)
  const phoneAskedAt = useRef(0)
  const counting = useRef<Promise<boolean> | null>(null)
  /** After Stop: the recorder's last lines are on their way. */
  const lastLines = useRef<Promise<void> | null>(null)

  const change = useCallback((next: KeptRide | null) => {
    current.current = next
    setRide(next)
  }, [])

  const keep = useCallback(() => {
    if (!current.current || leaving.current === current.current.riderId) return
    const batch = unkept.current
    unkept.current = []
    keptAt.current = Date.now()
    const { id } = current.current
    keepRide(current.current, batch).catch(() => {
      // Not written: with the next ones, so the phone never keeps a ride with a hole in it.
      if (current.current?.id === id) unkept.current = [...batch, ...unkept.current]
    })
  }, [])

  // ---------- finished rides, sent when there is a network ----------
  const send = useCallback(async (one: KeptRide, itsPoints: readonly RidePoint[]) => {
    const answer = await saveRide({
      id: one.id,
      bikeId: one.bikeId,
      startedAt: one.startedAt,
      endedAt: one.endedAt!,
      endedBy: one.endedBy!,
      finished: finishRide(one.log, itsPoints, one.startedAt, one.endedAt!, one.autoPause),
    })
    if (answer.status === 'saved') {
      setOthers((all) => all.filter((other) => other.id !== one.id))
      setTold((n) => n + 1)
      onlyInMemory.current.delete(one.id)
      await dropRide(one.id).catch(() => {})
      clearPhone(one.id)
    } else if (
      answer.status === 'refused' &&
      rider.current === one.riderId &&
      leaving.current !== one.riderId
    ) {
      const refused = { ...one, phase: 'refused' as const }
      setOthers((all) => all.map((other) => (other.id === one.id ? refused : other)))
      quietly(keepRide(refused, []))
    }
    return answer
  }, [])

  /** The ride is over and saved: on the phone first, so whatever the network does it isn't lost. */
  const store = useCallback(
    async (over: KeptRide) => {
      const itsPoints = points.current
      const batch = unkept.current
      points.current = []
      unkept.current = []
      change(null)
      const { id, stopAfterMin } = over
      const endedBy = over.endedBy!
      const { distanceM } = finishRide(over.log, itsPoints, over.startedAt, over.endedAt!)
      if (distanceM < RIDE_RULES.minRideM) {
        // Nothing to save. The rider never gets here with Save; a ride that ended by itself does.
        setEnded({ id, stopAfterMin, status: 'tooShort', distanceM, endedBy })
        quietly(dropRide(over.id))
        clearPhone(over.id)
        void discardRide(over.id).then(() => setTold((n) => n + 1))
        return
      }
      const waiting: KeptRide = { ...over, phase: 'waiting' }
      setEnded({ id, stopAfterMin, status: 'saving', distanceM, endedBy })
      if (over.phone) quietly(phoneRecorder(id)?.stop())
      await keepRide(waiting, batch).then(
        () => clearPhone(id),
        () => onlyInMemory.current.set(waiting.id, itsPoints),
      )
      if (rider.current !== waiting.riderId) return
      setOthers((all) => [...all, waiting])
      const answer = await send(waiting, itsPoints)
      if (rider.current !== waiting.riderId) return
      setEnded({
        id,
        stopAfterMin,
        status: answer.status,
        distanceM: answer.status === 'saved' ? answer.distanceM : distanceM,
        endedBy,
      })
    },
    [change, send],
  )

  const waitingRides = useRef<KeptRide[]>([])
  useEffect(() => {
    waitingRides.current = others.filter((other) => other.phase === 'waiting')
  }, [others])
  const sendWaiting = useCallback(() => {
    if (sending.current) return sending.current
    if (!navigator.onLine) return Promise.resolve()
    const work = async () => {
      try {
        for (const one of waitingRides.current) {
          const itsPoints =
            onlyInMemory.current.get(one.id) ?? (await keptPoints<RidePoint>(one.id))
          // Signed out meanwhile, or another rider in: it isn't theirs to send.
          if (one.riderId !== rider.current) return
          if ((await send(one, itsPoints)).status === 'later') return
        }
      } catch {
        // The phone's storage didn't answer: next time.
      }
    }
    sending.current = work().finally(() => (sending.current = null))
    return sending.current
  }, [send])

  const sendUnsent = useCallback(async () => {
    const mine = rider.current
    if (!mine) return 0
    await Promise.race([
      sendWaiting(),
      new Promise((resolve) => setTimeout(resolve, SEND_PATIENCE_MS)),
    ])
    const left = new Set(onlyInMemory.current.keys())
    // Still recording, or stopped with Save to choose: not sent either.
    if (current.current) left.add(current.current.id)
    const kept = await keptRides<KeptRide>().catch(() => [])
    for (const one of kept) if (one.riderId === mine) left.add(one.id)
    return left.size
  }, [sendWaiting])

  const leave = useCallback<RecordingState['leave']>(async (work, happened) => {
    const mine = rider.current
    leaving.current = mine
    const result = await work()
    if (happened(result)) {
      if (mine) {
        await forgetRidesOf(mine)
        await tidyPhone(() => undefined)
      }
    } else leaving.current = null
    return result
  }, [])

  // Rides nobody came back for (D94), also with nobody signed in.
  useEffect(() => {
    const forget = () => {
      if (document.visibilityState !== 'hidden')
        void forgetOldRides(Date.now()).then(() => tidyPhone(() => current.current?.id))
    }
    forget()
    document.addEventListener('visibilitychange', forget)
    return () => document.removeEventListener('visibilitychange', forget)
  }, [])

  // ---------- what the phone kept ----------
  useEffect(() => {
    if (!riderId) return
    const unwritten = onlyInMemory.current
    rider.current = riderId
    leaving.current = null
    let live = true
    void (async () => {
      try {
        const mine = (await keptRides<KeptRide>()).filter((one) => one.riderId === riderId)
        const open = mine.find((one) => one.phase === 'recording' || one.phase === 'stopped')
        const itsPoints = open ? await keptPoints<RidePoint>(open.id) : []
        // Started a new one while this was read.
        if (!live || current.current) return
        setOthers(mine.filter((one) => one !== open))
        if (open) {
          points.current = itsPoints
          interrupted.current = true
          // One from before the settings were kept with it (0.9.30) takes today's.
          change({ ...recordingSettings(), ...open })
        }
      } catch {
        // Nothing kept, or no storage.
      }
      if (live) setReadFor(riderId)
    })()
    return () => {
      // Another rider, or signed out: nothing of this one's is left in memory. Signed out without
      // choosing to, the ride so far is kept for when they are back.
      live = false
      if (leaving.current !== riderId) keep()
      // Nobody could stop it while signed out.
      if (current.current?.phone) quietly(phoneRecorder(current.current.id)?.stop())
      rider.current = null
      current.current = null
      points.current = []
      unkept.current = []
      unwritten.clear()
      setRide(null)
      setOthers([])
      setEnded(null)
      setReadFor(null)
    }
  }, [riderId, change, keep])

  useEffect(() => {
    if (!ready) return
    void sendWaiting()
    const again = () => {
      if (document.visibilityState !== 'hidden') void sendWaiting()
    }
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.removeEventListener('online', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [ready, sendWaiting])

  // Opened again with a ride open: straight to it, once, from the start screen or the Ride tab.
  const shownTo = useRef<string | null>(null)
  useEffect(() => {
    if (!ready || shownTo.current === riderId) return
    shownTo.current = riderId
    if (current.current && (pathname === paths.home || pathname === paths.ride))
      void navigate(paths.record)
  }, [ready, riderId, pathname, navigate])

  // ---------- recording ----------
  const running = ride?.phase === 'recording'

  /**
   * The ride ended without the rider in RoadKin: saved, never lost or discarded silently (D69). In the
   * app they choose first if they ended it in the notification, or had a long stop on the way (D97).
   */
  const finish = useCallback(
    (one: KeptRide, over: { endedAt: number; endedBy: EndedBy }) => {
      const done = { ...one, ...over, endedAt: Math.max(over.endedAt, one.startedAt + 1) }
      if (!one.phone || !asksFirst(one.log, over.endedBy)) return void store(done)
      quietly(phoneRecorder(one.id)?.stop())
      change({ ...done, phase: 'stopped' })
      keep()
    },
    [change, keep, store],
  )

  const checkOver = useCallback(
    (recorderRuns = false) => {
      const now = current.current
      if (!now || now.phase !== 'recording') return false
      const over = now.phone
        ? // The phone's recorder decides about a long stop: it is awake when this isn't.
          phoneRideOver(now.log, now.startedAt, Date.now(), recorderRuns)
        : overByItself(
            now.log,
            points.current,
            now.startedAt,
            Date.now(),
            now.stopAfterMin * 60_000,
          )
      if (over) finish(now, over)
      return over !== null
    },
    [finish],
  )

  const signal = useCallback(async () => {
    const now = current.current
    if (!now || signalling.current || Date.now() < signalAt.current) return
    signalling.current = true
    const answer = await stillRecording(now.id)
    const known =
      answer === 'unknown' ? await startRide(now.id, now.bikeId, now.startedAt) : answer === 'heard'
    signalling.current = false
    if (answer === 'unknown' && known) setTold((n) => n + 1)
    // One that got no answer changes nothing: the next just comes sooner (D67, D93).
    signalAt.current = Date.now() + (known ? SIGNAL_MS : SIGNAL_AGAIN_MS)
  }, [])

  /**
   * Counts what the phone has recorded since the last time, one reading of the file at a time.
   * Answers whether the recorder still runs. The recorder decides about a long stop, not the page:
   * it may be the only one awake.
   */
  const countPhone = useCallback((): Promise<boolean> => {
    async function count() {
      const before = current.current
      const recorder = before?.phone && phoneRecorder(before.id)
      if (!recorder) return false
      const { text, next, running: runs } = await readOn(recorder, before.phone!.next)
      const now = current.current
      // Saved or discarded meanwhile.
      if (now?.id !== before.id || next === now.phone!.next) return runs
      const counted = countLines(
        text,
        {
          log: now.log,
          startedAt: now.startedAt,
          restarted: now.phone!.restarted,
          until: now.endedAt,
        },
        points.current,
      )
      for (const point of counted.points) {
        points.current.push(point)
        unkept.current.push(point)
      }
      const after = { ...now, log: counted.log, phone: { next, restarted: counted.restarted } }
      change(after)
      if (counted.over && now.phase === 'recording') finish(after, counted.over)
      else if (Date.now() - keptAt.current > KEEP_MS) keep()
      return runs
    }
    counting.current ??= count().finally(() => (counting.current = null))
    return counting.current
  }, [change, finish, keep])

  // ---------- in the Android app ----------
  useEffect(() => {
    const recorder = running && current.current?.phone ? phoneRecorder(current.current.id) : null
    if (!recorder) return
    let over = false
    let busy = false
    let lookedAt = 0
    let starts = 0

    const look = async () => {
      const hidden = document.visibilityState === 'hidden'
      if (over || busy || (hidden && Date.now() - lookedAt < READ_BEHIND_MS)) return
      busy = true
      lookedAt = Date.now()
      try {
        await lastLines.current
        const runs = await countPhone()
        // Only once everything written is counted: before, the last reading looks hours old.
        if (over || current.current?.phase !== 'recording' || checkOver(runs)) return
        if (runs) {
          starts = 0
          setPhoneProblem(null)
          setGpsBlocked(false)
        } else if (!hidden && Date.now() - phoneAskedAt.current > STARTING_MS) {
          // Not started yet, or the phone ended it (a crash, an empty battery): carry on.
          const asks = mayAsk.current
          mayAsk.current = false
          const rest = current.current.log.rest
          await recorder.start({
            resume: true,
            quietly: !asks,
            stillMinutes: current.current.stopAfterMin,
            ...(rest ? { rest: { since: rest.since, ...rest.spot } } : {}),
          })
          phoneAskedAt.current = Date.now()
          setGpsBlocked(false)
          // Asked twice already, and it never ran.
          if (++starts > 2) setPhoneProblem('failed')
        }
        void signal()
      } catch (error) {
        const { code } = error as { code?: string }
        setGpsBlocked(code === 'denied')
        setPhoneProblem(
          code === 'denied' ? null : code === 'gpsOff' || code === 'busy' ? code : 'failed',
        )
      } finally {
        busy = false
      }
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') keep()
      else void look()
    }

    void look()
    const timer = window.setInterval(() => void look(), READ_MS)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('appInFront', onVisibility)
    window.addEventListener('pagehide', keep)
    const release = holdUpdatePrompt()
    return () => {
      over = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('appInFront', onVisibility)
      window.removeEventListener('pagehide', keep)
      release()
    }
  }, [running, checkOver, countPhone, keep, signal])

  // ---------- in a browser ----------
  useEffect(() => {
    if (!running || current.current?.phone || !('geolocation' in navigator)) return
    let watch: number | null = null
    let lock: WakeLockSentinel | null = null
    let over = false

    const listen = () => {
      if (watch !== null) navigator.geolocation.clearWatch(watch)
      watch = navigator.geolocation.watchPosition(
        ({ coords }) => {
          // Away for hours: the ride ended back then, and this reading isn't part of it.
          if (over || checkOver()) return
          const now = current.current!
          setGpsBlocked(false)
          const { log, point } = addFix(
            now.log,
            { t: Date.now(), lat: coords.latitude, lon: coords.longitude, acc: coords.accuracy },
            now.startedAt,
            interrupted.current,
          )
          if (log === now.log) return
          interrupted.current = document.visibilityState === 'hidden'
          if (point) {
            points.current.push(point)
            unkept.current.push(point)
          }
          change({ ...now, log })
          if (Date.now() - keptAt.current > KEEP_MS) keep()
        },
        (error) => setGpsBlocked(error.code === error.PERMISSION_DENIED),
        { enableHighAccuracy: true, maximumAge: 0 },
      )
    }
    const keepScreenOn = async () => {
      if (!('wakeLock' in navigator) || lock) return
      try {
        const got = await navigator.wakeLock.request('screen')
        if (over) return void got.release()
        lock = got
        setScreenOn(true)
        got.addEventListener('release', () => {
          lock = null
          setScreenOn(false)
        })
      } catch {
        // Refused (a low battery, say): the screen says so.
      }
    }
    const onVisibility = () => {
      interrupted.current = true
      if (document.visibilityState === 'hidden') return keep()
      // Back: carry on, with nothing to tap. Some phones let the old watch sleep on.
      if (checkOver()) return
      listen()
      void keepScreenOn()
      void signal()
    }

    if (checkOver()) return
    listen()
    void keepScreenOn()
    const timer = window.setInterval(() => {
      if (!checkOver()) void signal()
    }, TICK_MS)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', keep)
    const release = holdUpdatePrompt()
    return () => {
      over = true
      if (watch !== null) navigator.geolocation.clearWatch(watch)
      void lock?.release().catch(() => {})
      setScreenOn(false)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', keep)
      release()
    }
  }, [running, change, checkOver, keep, signal])

  // Stopped, with Save or Discard to choose: a Reload may still wait.
  const stopped = ride?.phase === 'stopped'
  useEffect(() => (stopped ? holdUpdatePrompt() : undefined), [stopped])

  // In the app the ride rests instead (D97).
  const askStill =
    running &&
    !ride?.phone &&
    (ride?.log.still?.ms ?? 0) >= (ride?.stopAfterMin ?? 0) * 60_000 - ASK_BEFORE_MS
  useEffect(() => {
    // Never a sound from a pocket.
    if (askStill && !chimed.current && document.visibilityState !== 'hidden') chime()
    chimed.current = askStill
  }, [askStill])

  // ---------- what the rider does ----------
  const start = useCallback(
    (bikeId: string | null) => {
      if (current.current || !riderId) return
      const startedAt = Date.now()
      const next: KeptRide = {
        id: crypto.randomUUID(),
        riderId,
        bikeId,
        startedAt,
        endedAt: null,
        endedBy: null,
        log: emptyLog,
        ...recordingSettings(),
        phase: 'recording',
        ...(phoneRecorder() ? { phone: phoneStart } : {}),
      }
      mayAsk.current = true
      phoneAskedAt.current = 0
      setPhoneProblem(null)
      points.current = []
      unkept.current = []
      interrupted.current = false
      setGpsBlocked(false)
      setEnded(null)
      change(next)
      keep()
      // Without a network the first signal says it again.
      signalAt.current = startedAt + SIGNAL_AGAIN_MS
      void startRide(next.id, bikeId, startedAt).then((ok) => {
        if (!ok) return
        signalAt.current = startedAt + SIGNAL_MS
        setTold((n) => n + 1)
      })
    },
    [riderId, change, keep],
  )

  const stop = useCallback(() => {
    const now = current.current
    if (!now || now.phase !== 'recording') return
    // Resting: it ended where the rider stopped.
    const endedAt = Math.max(now.log.rest?.from ?? Date.now(), now.startedAt + 1)
    change({ ...now, phase: 'stopped', endedAt, endedBy: 'rider' })
    keep()
    const recorder = now.phone && phoneRecorder(now.id)
    if (!recorder) return
    const finish = async () => {
      await recorder.stop()
      // Until it has written its last lines. One only just asked to start may still be starting.
      const starting = () => Date.now() - phoneAskedAt.current < STARTING_MS
      for (let tries = 0; tries < 25 && ((await countPhone()) || starting()); tries++) {
        await new Promise((resolve) => setTimeout(resolve, 200))
        await recorder.stop()
      }
      await countPhone()
      keep()
    }
    lastLines.current = finish()
      .catch(() => {})
      .finally(() => (lastLines.current = null))
  }, [change, countPhone, keep])

  const keepRecording = useCallback(() => {
    const now = current.current
    if (!now) return
    if (now.phone && now.phase === 'recording') {
      // Its answer comes the way of its readings.
      quietly(phoneRecorder(now.id)?.keepGoing().then(countPhone))
      return
    }
    if (now.phase === 'stopped') {
      // From Stop until now nothing was recorded.
      interrupted.current = true
      mayAsk.current = true
      phoneAskedAt.current = 0
      const rested = endRest(now.log, 0)
      const lastT = points.current.at(-1)?.[3] ?? 0
      for (const point of rested.points)
        if (point[3] > lastT) {
          points.current.push(point)
          unkept.current.push(point)
        }
      change({
        ...now,
        phase: 'recording',
        endedAt: null,
        endedBy: null,
        log: stillRiding(rested.log),
      })
    } else change({ ...now, log: stillRiding(now.log) })
    keep()
  }, [change, countPhone, keep])

  /** The ride ended at this long stop: what came after it is deleted, on the phone too. */
  const endHere = useCallback(
    async (from: number) => {
      await lastLines.current
      const now = current.current
      if (now?.phase !== 'stopped') return
      const cut = endAt(now.log, points.current, from)
      points.current = cut.points
      unkept.current = []
      // Its lines are all counted; nothing may count the deleted part again.
      const next: KeptRide = {
        ...now,
        log: cut.log,
        endedAt: Math.max(from, now.startedAt + 1),
        endedBy: 'rider',
        phone: phoneStart,
      }
      change(next)
      await phoneRecorder(now.id)
        ?.clear()
        .catch(() => {})
      quietly(rewriteRide(next, cut.points))
    },
    [change],
  )

  const save = useCallback(() => {
    const saveNow = () => {
      const now = current.current
      if (now?.phase === 'stopped') void store(now)
    }
    if (lastLines.current) void lastLines.current.then(saveNow)
    else saveNow()
  }, [store])

  const discard = useCallback(async () => {
    const now = current.current
    if (!now) return
    points.current = []
    unkept.current = []
    change(null)
    await dropRide(now.id).catch(() => {})
    clearPhone(now.id)
    // The server forgets a start it never hears of again; this only makes it sooner.
    void discardRide(now.id).then(() => setTold((n) => n + 1))
  }, [change])
  const seen = useCallback(() => setEnded(null), [])

  const dropRefused = useCallback(async () => {
    const refused = others.filter((other) => other.phase === 'refused')
    setOthers((all) => all.filter((other) => other.phase !== 'refused'))
    for (const one of refused) {
      await dropRide(one.id).catch(() => {})
      void discardRide(one.id)
    }
  }, [others])

  const value = useMemo<RecordingState>(() => {
    const recording: Recording | null = ride && {
      id: ride.id,
      startedAt: ride.startedAt,
      endedAt: ride.endedAt,
      distanceM: ride.log.distanceM,
      gaps: ride.log.gaps,
      restingSince: ride.log.rest?.from ?? null,
      restedMs: (until) => restedMs(ride.log, until),
      longStops: ride.phase === 'stopped' ? longStops(ride.log) : [],
      endedBy: ride.endedBy,
      heardAt: ride.log.last?.t ?? null,
      askStill,
      gpsBlocked: gpsBlocked || (!ride.phone && !('geolocation' in navigator)),
      phoneProblem,
      screenMayGoOff: !ride.phone && !screenOn,
    }
    return {
      ready,
      recording,
      ended,
      told,
      waiting: others.filter((other) => other.phase === 'waiting').length,
      refused: others.filter((other) => other.phase === 'refused').length,
      start,
      stop,
      save,
      keepRecording,
      endHere,
      discard,
      seen,
      dropRefused,
      sendUnsent,
      leave,
    }
  }, [
    ready,
    ride,
    others,
    askStill,
    gpsBlocked,
    phoneProblem,
    screenOn,
    start,
    stop,
    save,
    keepRecording,
    endHere,
    discard,
    seen,
    dropRefused,
    sendUnsent,
    leave,
    ended,
    told,
  ])

  return <RecordingContext value={value}>{children}</RecordingContext>
}
