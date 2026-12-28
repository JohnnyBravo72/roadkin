import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { endRiding, myRiding, saveTimeZone, startRiding, type Riding } from '../../lib/api/riding'
import { holdUpdatePrompt } from '../../pwa/updateHold'
import { useAuth } from '../auth/authContext'
import { useRidingVersion } from '../live/liveContext'
import { useRecording } from '../recording/recordingContext'
import { keepRiding, keptRiding } from './keptRiding'
import { RidingContext } from './ridingContext'

/** The database's default: nothing to save for a rider in Latvia. */
const DEFAULT_TIME_ZONE = 'Europe/Riga'
const TIME_ZONE_KEY = 'roadkin.timeZone'
/** The longest a browser timer can wait; riding mode never lasts that long. */
const MAX_TIMER_MS = 2 ** 31 - 1

/**
 * The rider's own riding mode (D63): read at the start, on a live change and when the app comes
 * back; off by itself when its time is up. While it is on, the page carries `data-riding` (a larger
 * SOS pill and the Ride button's ring, src/styles/tokens.css) and the "new version" card waits.
 */
export function RidingProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  const riderId = status === 'signedIn' ? (user?.id ?? null) : null
  const live = useRidingVersion()
  const { recording, told } = useRecording()
  const [known, setKnown] = useState<{ riderId: string; riding: Riding | null } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!riderId) return
    let current = true
    void myRiding().then((result) => {
      if (!current) return
      setNow(Date.now())
      // Without an answer the last one stands, until its time is up.
      if (!result.ok) return
      keepRiding(riderId, result.value)
      setKnown({ riderId, riding: result.value })
    })
    return () => {
      current = false
    }
  }, [riderId, live, attempt, told])

  // What the phone knew last, until the server answers: without a network that can take long.
  const kept = useMemo(() => (riderId ? keptRiding(riderId, now) : null), [riderId, now])
  const last = known && known.riderId === riderId ? known.riding : kept
  const riding = last && Date.parse(last.until) > now ? last : null

  // Its time is up: off at once, without a network too.
  const until = riding?.until ?? null
  useEffect(() => {
    if (!until) return
    const left = Math.min(Date.parse(until) - Date.now(), MAX_TIMER_MS)
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, left) + 50)
    return () => window.clearTimeout(timer)
  }, [until])

  // A recording may have started without a network: the server's riding mode comes later.
  const on = riding !== null || (recording !== null && recording.endedAt === null)
  useEffect(() => {
    if (!on) return
    document.documentElement.dataset.riding = ''
    const release = holdUpdatePrompt()
    return () => {
      delete document.documentElement.dataset.riding
      release()
    }
  }, [on])

  useEffect(() => {
    if (!riderId) return
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    const saved = localStorage.getItem(TIME_ZONE_KEY)
    const mark = `${riderId} ${zone}`
    if (!zone || saved === mark || (saved === null && zone === DEFAULT_TIME_ZONE)) return
    void saveTimeZone(riderId, zone).then((ok) => {
      if (ok) localStorage.setItem(TIME_ZONE_KEY, mark)
    })
  }, [riderId])

  const change = useCallback(async (run: () => Promise<boolean>) => {
    const done = await run()
    if (done) setAttempt((n) => n + 1)
    return done
  }, [])
  const value = useMemo(
    () => ({ riding, on, start: () => change(startRiding), end: () => change(endRiding) }),
    [riding, on, change],
  )
  return <RidingContext value={value}>{children}</RidingContext>
}
