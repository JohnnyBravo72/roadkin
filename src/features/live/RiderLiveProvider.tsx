import { useEffect, useState, type ReactNode } from 'react'
import { watchRider } from '../../lib/api/riderLive'
import { useAuth } from '../auth/authContext'
import { LiveContext, type LiveVersions } from './liveContext'
import { createLiveSchedule } from './liveSchedule'

/**
 * While a rider is signed in, listens for the database's "something changed" signals
 * (src/lib/api/riderLive.ts) and for the app coming back to the front, the network or its channel
 * (liveSchedule.ts), and counts them. The Friends lists and Home's badge, the Ride tab and a
 * ride's page, the inbox and Home's bell, and the chats ask again when their count changes, and
 * RideNewsWatcher says what changed on the rides.
 */
export function RiderLiveProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  const riderId = status === 'signedIn' ? (user?.id ?? null) : null
  const [versions, setVersions] = useState<LiveVersions>({
    kin: 0,
    ride: 0,
    inbox: 0,
    riding: 0,
    chat: 0,
    sos: 0,
    at: 0,
  })

  useEffect(() => {
    if (!riderId) return
    const schedule = createLiveSchedule((due) => {
      setVersions((v) => ({
        kin: due.has('kin') ? v.kin + 1 : v.kin,
        ride: due.has('ride') ? v.ride + 1 : v.ride,
        inbox: due.has('inbox') ? v.inbox + 1 : v.inbox,
        riding: due.has('riding') ? v.riding + 1 : v.riding,
        chat: due.has('chat') ? v.chat + 1 : v.chat,
        sos: due.has('sos') ? v.sos + 1 : v.sos,
        at: Date.now(),
      }))
    })
    const stop = watchRider(riderId, {
      onSignal: schedule.signal,
      onJoined: schedule.joined,
      onLost: schedule.lost,
    })
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') schedule.away()
      else schedule.back()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', schedule.back)
    window.addEventListener('focus', schedule.focused)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('online', schedule.back)
      window.removeEventListener('focus', schedule.focused)
      schedule.stop()
      stop()
    }
  }, [riderId])

  return <LiveContext value={versions}>{children}</LiveContext>
}
