import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { savePushSubscription } from '../../lib/api/push'
import { inNativeApp } from '../../lib/nativeApp'
import { useAuth } from '../auth/authContext'
import { openedFromNotification } from './appPhone'
import { currentSubscription, rememberPushFor, renewPushOnThisPhone } from './thisPhone'

/**
 * Keeps push in step with the app (RK-206): a tapped notification opens its screen in the running
 * app, without a reload; and at every start, sign-in and change of language this phone's
 * subscription is saved again, since browsers renew it by themselves. When the browser lost it but
 * still allows notifications the rider turned on here, the phone registers again (at start and
 * whenever the app comes back to the screen), so pushes, staff's report pushes too, don't stop
 * unnoticed. Draws nothing.
 */
export function PushWatcher() {
  const { status, user } = useAuth()
  const { i18n } = useTranslation()
  const navigate = useNavigate()
  const riderId = status === 'signedIn' ? (user?.id ?? null) : null
  const language = i18n.language

  useEffect(() => {
    if (!riderId) return
    const rider = riderId
    let current = true
    void currentSubscription().then((subscription) => {
      if (!current) return
      if (subscription) {
        // On here, for this rider: remembered, so a lost registration can come back.
        rememberPushFor(rider)
        void savePushSubscription(subscription, language)
      } else {
        void renew()
      }
    })
    async function renew() {
      const renewed = await renewPushOnThisPhone(rider)
      if (renewed && current) void savePushSubscription(renewed, language)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void renew()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      current = false
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [riderId, language])

  useEffect(() => {
    if (!inNativeApp()) return
    const open = () =>
      void openedFromNotification().then((path) => {
        if (path !== null) void navigate(`/${path}`)
      })
    open()
    window.addEventListener('notificationOpened', open)
    return () => window.removeEventListener('notificationOpened', open)
  }, [navigate])

  useEffect(() => {
    const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined
    if (!worker) return
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; path?: unknown } | null
      if (data?.type === 'roadkin:open' && typeof data.path === 'string') {
        void navigate(`/${data.path}`)
      }
    }
    worker.addEventListener('message', onMessage)
    return () => worker.removeEventListener('message', onMessage)
  }, [navigate])

  return null
}
