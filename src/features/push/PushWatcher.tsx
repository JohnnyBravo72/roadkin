import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { savePushSubscription } from '../../lib/api/push'
import { useAuth } from '../auth/authContext'
import { currentSubscription } from './thisPhone'

/**
 * Keeps push in step with the app (RK-206): a tapped notification opens its screen in the running
 * app, without a reload; and at every start, sign-in and change of language this phone's
 * subscription is saved again, since browsers renew it by themselves. Draws nothing.
 */
export function PushWatcher() {
  const { status, user } = useAuth()
  const { i18n } = useTranslation()
  const navigate = useNavigate()
  const riderId = status === 'signedIn' ? (user?.id ?? null) : null
  const language = i18n.language

  useEffect(() => {
    if (!riderId) return
    void currentSubscription().then((subscription) => {
      if (subscription) void savePushSubscription(subscription, language)
    })
  }, [riderId, language])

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
