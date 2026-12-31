import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { inNativeApp } from '../../lib/nativeApp'
import { useAuth } from '../auth/authContext'
import { openedFromNotification } from './appPhone'
import { checkPush, setPushHealth } from './pushHealth'

/** Coming back to the app asks again after this long, or at once while something is wrong. */
const AGAIN_MS = 60_000

/**
 * Keeps push in step with the app (RK-206): a tapped notification opens its screen in the running
 * app, without a reload; and at every start, sign-in, change of language and return to the screen it
 * checks that this phone is still registered (pushHealth.ts): saved again, since browsers renew it by
 * themselves, and registered anew when it was lost. What it can't put right, Home says
 * (PushWarning). Draws nothing.
 */
export function PushWatcher() {
  const { status, user } = useAuth()
  const { i18n } = useTranslation()
  const navigate = useNavigate()
  const riderId = status === 'signedIn' ? (user?.id ?? null) : null
  const language = i18n.language

  const signedInAs = useRef(riderId)

  useEffect(() => {
    signedInAs.current = riderId
    if (!riderId) {
      if (status === 'signedOut') setPushHealth('unknown')
      return
    }
    const rider = riderId
    let current = true
    let busy = false
    let fineAt = 0
    async function check() {
      if (busy || Date.now() - fineAt < AGAIN_MS) return
      busy = true
      const health = await checkPush(rider, language, () => signedInAs.current === rider).catch(
        () => 'lost' as const,
      )
      busy = false
      if (!current || !health) return
      if (health === 'ok' || health === 'off') fineAt = Date.now()
      setPushHealth(health)
    }
    const look = () => {
      if (document.visibilityState === 'visible') void check()
    }
    void check()
    document.addEventListener('visibilitychange', look)
    window.addEventListener('online', look)
    return () => {
      current = false
      document.removeEventListener('visibilitychange', look)
      window.removeEventListener('online', look)
    }
  }, [riderId, status, language])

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
