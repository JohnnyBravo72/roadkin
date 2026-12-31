import { nativeBridge } from '../../lib/nativeApp'

/**
 * Notifications in the Android app (N6, docs/NATIVE_APP_PLAN.md): Google carries them, sealed for
 * this phone's own keys. The other side: android/app/src/main/java/lv/roadkin/app/PushPlugin.java.
 */

/** What an app's address starts with in the database (*_app_push.sql). */
export const APP_ADDRESS = 'fcm-app:'

/** The parts of a browser's PushSubscription that RoadKin uses; the app has the same. */
export type PhoneSubscription = Pick<PushSubscription, 'endpoint' | 'toJSON'>

export interface AppPushState {
  /** False in a build without a Firebase project. */
  available: boolean
  allowed: 'granted' | 'denied' | 'prompt'
  on: boolean
}

function call<T>(method: string): Promise<T> {
  const bridge = nativeBridge()
  return bridge
    ? (bridge.nativePromise('RoadKinPush', method) as Promise<T>)
    : Promise.reject(new Error('Not in the app'))
}

type Phone = { token?: string; p256dh?: string; auth?: string } | undefined

function subscription(phone: Phone): PhoneSubscription | null {
  if (!phone?.token || !phone.p256dh || !phone.auth) return null
  const endpoint = APP_ADDRESS + phone.token
  const keys = { p256dh: phone.p256dh, auth: phone.auth }
  return { endpoint, toJSON: () => ({ endpoint, keys }) }
}

export const appPushState = () => call<AppPushState>('state')
export const appSubscription = async () => subscription(await call<Phone>('current'))
/** A new address from Google, with the same keys. */
export const renewAppPush = async () => subscription(await call<Phone>('renew'))
export const endAppPush = () => call<unknown>('end')

/** Asks the rider, if the phone has to; null when they said no. */
export async function startAppPush(): Promise<PhoneSubscription | null> {
  try {
    return subscription(await call<Phone>('start'))
  } catch (error) {
    if ((error as { code?: string }).code === 'denied') return null
    throw error
  }
}

/** The screen of a notification the rider tapped, once. */
export async function openedFromNotification(): Promise<string | null> {
  try {
    return (await call<{ path?: string }>('takePath')).path ?? null
  } catch {
    return null // An older app file.
  }
}
