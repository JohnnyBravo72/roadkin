/**
 * Push on this phone, as the browser sees it (RK-206). The database side is src/lib/api/push.ts.
 */

/**
 * 'unavailable': this build has no push key, so the app offers nothing. 'install': an iPhone, where
 * push needs the app on the home screen. 'denied': blocked in the phone's settings.
 */
export type PhonePush = 'unavailable' | 'unsupported' | 'install' | 'denied' | 'off' | 'on'

const pushKey = () => import.meta.env.VITE_VAPID_PUBLIC_KEY ?? ''

/** iPhones and iPads; an iPad calls itself a Mac, but one with a touch screen. */
function isAppleMobile(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  )
}

const isInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches === true

async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!('serviceWorker' in navigator)) return undefined
  // Not `ready`, which waits for ever without a service worker (development).
  return navigator.serviceWorker.getRegistration()
}

/** This phone's subscription, or null. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  try {
    return (await (await registration())?.pushManager?.getSubscription()) ?? null
  } catch {
    return null
  }
}

export async function phonePush(): Promise<PhonePush> {
  if (!pushKey()) return 'unavailable'
  const supported = 'PushManager' in window && 'Notification' in window
  if (!supported) return isAppleMobile() && !isInstalled() ? 'install' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  if (!(await registration())) return 'unsupported'
  return Notification.permission === 'granted' && (await currentSubscription()) ? 'on' : 'off'
}

/** Asks the rider (the phone's own question) and subscribes. Null when they said no. */
export async function startPushOnThisPhone(): Promise<PushSubscription | null> {
  if ((await Notification.requestPermission()) !== 'granted') return null
  const worker = await registration()
  if (!worker) return null
  return worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKey() })
}

/**
 * Ends it in the browser, also without a network or a session: the push service then refuses what
 * is still sent, and the database forgets the phone.
 */
export async function endPushOnThisPhone(): Promise<void> {
  try {
    await (await currentSubscription())?.unsubscribe()
  } catch {
    // Nothing to end.
  }
}
