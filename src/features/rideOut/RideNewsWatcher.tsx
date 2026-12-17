import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../components/toast/toastContext'
import { myRideStates } from '../../lib/api/rideStates'
import { useAuth } from '../auth/authContext'
import { useRideVersion } from '../live/liveContext'
import { useRiding } from '../riding/ridingContext'
import { keepRides, knownRides } from './knownRides'
import { knownRidesOf, rideNews, rideNewsToast } from './rideNews'

/**
 * Says on any screen what others changed on the rider's ride-outs (M5 task 5): at the start, on a
 * live change and when the app comes back, the rides are read once and compared with what the
 * phone last knew, for at most one toast. Draws nothing itself.
 */
export function RideNewsWatcher() {
  const { t } = useTranslation()
  const { status, user } = useAuth()
  const riderId = status === 'signedIn' ? (user?.id ?? null) : null
  const live = useRideVersion()
  const toast = useToast()
  const riding = useRiding().riding !== null

  useEffect(() => {
    // In riding mode nothing but a safety alert interrupts (D63). What changed meanwhile is said
    // when it ends: the rides are compared with what the phone knew before.
    if (!riderId || riding) return
    let current = true
    void myRideStates().then((states) => {
      // No answer, or the phone was locked meanwhile and nobody would see the toast: the next
      // read compares with the same rides as this one.
      if (!current || states === null || document.visibilityState === 'hidden') return
      const before = knownRides(riderId)
      keepRides(riderId, knownRidesOf(states))
      const news = before ? rideNewsToast(rideNews(before, states, Date.now()), t) : null
      if (news) toast(news.message, { icon: news.icon, long: news.long })
    })
    return () => {
      current = false
    }
  }, [riderId, riding, live, t, toast])

  return null
}
