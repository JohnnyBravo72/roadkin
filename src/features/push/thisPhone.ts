import { inNativeApp } from '../../lib/nativeApp'
import {
  appPushState,
  appSubscription,
  endAppPush,
  renewAppPush,
  startAppPush,
  type PhoneSubscription,
} from './appPhone'

/**
 * Push on this phone, as the browser sees it (RK-206), or RoadKin's Android app (appPhone.ts). The
 * database side is src/lib/api/push.ts.
 */

/**
 * 'unavailable': this build has no push key, so the app offers nothing. 'install': an iPhone, where
 * push needs the app on the home screen. 'denied': blocked in the phone's settings. 'app': an
 * Android app file without notifications (before N6, docs/NATIVE_APP_PLAN.md).
 */
export type PhonePush = 'unavailable' | 'app' | 'unsupported' | 'install' | 'denied' | 'off' | 'on'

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

/** Waits, at most 10 seconds, for a service worker that is only starting (the app's first moments). */
export async function workerReady(): Promise<void> {
  if (inNativeApp() || !('serviceWorker' in navigator)) return
  if (await registration().catch(() => undefined)) return
  await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((resolve) => setTimeout(resolve, 10_000)),
  ])
}

/** This phone's subscription, or null. */
export async function currentSubscription(): Promise<PhoneSubscription | null> {
  try {
    if (inNativeApp()) return await appSubscription()
    return (await (await registration())?.pushManager?.getSubscription()) ?? null
  } catch {
    return null
  }
}

export async function phonePush(): Promise<PhonePush> {
  if (inNativeApp()) {
    const state = await appPushState().catch(() => null)
    if (!state?.available) return 'app'
    if (state.allowed === 'denied') return 'denied'
    return state.allowed === 'granted' && state.on ? 'on' : 'off'
  }
  if (!pushKey()) return 'unavailable'
  const supported = 'PushManager' in window && 'Notification' in window
  if (!supported) return isAppleMobile() && !isInstalled() ? 'install' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  if (!(await registration())) return 'unsupported'
  return Notification.permission === 'granted' && (await currentSubscription()) ? 'on' : 'off'
}

/**
 * The rider who turned notifications on on this phone, until they turn them off (or delete the
 * account). With it the phone can register again by itself when the browser lost its registration but
 * still allows notifications, and when the same rider signs in again (renewPushOnThisPhone). Only an
 * account id, and only on this phone.
 */
const CHOSEN_KEY = 'roadkin.pushFor'

export function pushChosenFor(): string | null {
  try {
    return localStorage.getItem(CHOSEN_KEY)
  } catch {
    return null
  }
}

export function rememberPushFor(riderId: string): void {
  try {
    localStorage.setItem(CHOSEN_KEY, riderId)
  } catch {
    // Private mode: nothing to remember, nothing renewed.
  }
}

export function forgetPushChoice(): void {
  try {
    localStorage.removeItem(CHOSEN_KEY)
  } catch {
    // Nothing kept.
  }
}

/**
 * Registers this phone again without asking, for `riderId`, if that rider turned notifications on
 * here, the browser still allows them and its registration is gone (the push service had ended it).
 * Null otherwise, or when the browser refuses.
 */
export async function renewPushOnThisPhone(riderId: string): Promise<PhoneSubscription | null> {
  try {
    if (pushChosenFor() !== riderId) return null
    if (inNativeApp()) {
      const { available, allowed, on } = await appPushState()
      return available && allowed === 'granted' && !on ? await startAppPush() : null
    }
    if (!pushKey()) return null
    if (!('Notification' in window) || Notification.permission !== 'granted') return null
    if (await currentSubscription()) return null
    const worker = await registration()
    if (!worker?.pushManager) return null
    return await worker.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: pushKey(),
    })
  } catch {
    return null
  }
}

/**
 * A new address in place of one the push service calls gone, which the browser may go on holding.
 * Null when the phone can't get one.
 */
export async function replacePushOnThisPhone(): Promise<PhoneSubscription | null> {
  try {
    if (inNativeApp()) return await renewAppPush()
    const manager = (await registration())?.pushManager
    if (!manager) return null
    await (await manager.getSubscription())?.unsubscribe()
    return await manager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKey() })
  } catch {
    return null
  }
}

/** Asks the rider (the phone's own question) and subscribes. Null when they said no. */
export async function startPushOnThisPhone(): Promise<PhoneSubscription | null> {
  if (inNativeApp()) return startAppPush()
  if ((await Notification.requestPermission()) !== 'granted') return null
  const worker = await registration()
  if (!worker) return null
  return worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKey() })
}

/**
 * Ends it in the browser, also without a network or a session: the push service then refuses what
 * is still sent, and the database forgets the phone. After signing out the choice stays, for when
 * that rider signs in here again; turnPushOff (pushHealth.ts) forgets it too.
 */
export async function endPushOnThisPhone(): Promise<void> {
  try {
    if (inNativeApp()) return void (await endAppPush())
    await (await (await registration())?.pushManager?.getSubscription())?.unsubscribe()
  } catch {
    // Nothing to end.
  }
}
