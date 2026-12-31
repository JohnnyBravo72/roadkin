import { useSyncExternalStore } from 'react'
import { removePushSubscription, savePushSubscription } from '../../lib/api/push'
import type { PhoneSubscription } from './appPhone'
import {
  currentSubscription,
  endPushOnThisPhone,
  forgetPushChoice,
  phonePush,
  pushChosenFor,
  rememberPushFor,
  renewPushOnThisPhone,
  replacePushOnThisPhone,
  startPushOnThisPhone,
  workerReady,
} from './thisPhone'

/**
 * Whether notifications really reach this phone (RK-206): asked each time the app opens or comes back
 * (PushWatcher), shown on Home when they don't (PushWarning). A friend's SOS comes as one, so a rider
 * who turned them on must never lose them unnoticed.
 *
 * 'ok': the database has this phone. 'off': nobody signed in here turned them on, or can't.
 * 'blocked': turned on here, but the phone's settings refuse them. 'lost': turned on here, and the
 * app couldn't put it right by itself. 'unknown': not asked yet.
 */
export type PushHealth = 'unknown' | 'ok' | 'off' | 'blocked' | 'lost'

let health: PushHealth = 'unknown'
const listeners = new Set<() => void>()

export function setPushHealth(next: PushHealth): void {
  if (next === health) return
  health = next
  listeners.forEach((listener) => listener())
}

export function usePushHealth(): PushHealth {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => health,
  )
}

/** Saves the address; one the push service had called gone is replaced by a new one first. */
async function keep(subscription: PhoneSubscription, language: string) {
  const saved = await savePushSubscription(subscription, language)
  if (saved !== 'gone') return saved
  const fresh = await replacePushOnThisPhone()
  return fresh ? savePushSubscription(fresh, language) : 'failed'
}

/** An app that may show nothing still has an address: an SOS sent there would count as arrived. */
async function forgetDeafPhone() {
  const deaf = await currentSubscription()
  if (deaf) await removePushSubscription(deaf.endpoint)
}

/**
 * Looks, and puts right what it can without asking the rider. Null when it can't tell now (no
 * network). `stillHere`: whether that rider is still the one signed in.
 */
export async function checkPush(
  riderId: string,
  language: string,
  stillHere: () => boolean,
): Promise<PushHealth | null> {
  const chosen = pushChosenFor() === riderId
  if (chosen) await workerReady()
  const state = await phonePush()
  if (state === 'app') return null
  if (state !== 'on' && !chosen) return 'off'
  if (state === 'unavailable' || state === 'install') return 'off'
  if (state === 'denied') {
    await forgetDeafPhone()
    return 'blocked'
  }
  let subscription = state === 'on' ? await currentSubscription() : null
  if (!subscription) {
    if (!navigator.onLine) return null
    subscription = await renewPushOnThisPhone(riderId)
    if (subscription && !stillHere()) {
      // Signed out meanwhile: nothing may come for them here.
      await endPushOnThisPhone()
      return null
    }
    if (!subscription) {
      if (state === 'off') await forgetDeafPhone()
      return 'lost'
    }
  }
  if (!stillHere()) return null
  rememberPushFor(riderId)
  const saved = await keep(subscription, language)
  if (saved === 'offline' || (saved === 'failed' && !navigator.onLine)) return null
  return saved === 'saved' ? 'ok' : 'lost'
}

/** The rider turns them on. 'refused': they said no to the phone's own question. */
export async function turnPushOn(
  riderId: string,
  language: string,
): Promise<'on' | 'refused' | 'failed'> {
  try {
    const subscription = await startPushOnThisPhone()
    if (!subscription) {
      if (pushChosenFor() === riderId) setPushHealth('blocked')
      return 'refused'
    }
    if ((await keep(subscription, language)) === 'saved') {
      rememberPushFor(riderId)
      setPushHealth('ok')
      return 'on'
    }
    await endPushOnThisPhone()
    return 'failed'
  } catch {
    return 'failed'
  }
}

/** The rider turns them off: the phone never registers again by itself. */
export async function turnPushOff(): Promise<void> {
  const subscription = await currentSubscription()
  forgetPushChoice()
  setPushHealth('off')
  await endPushOnThisPhone()
  if (subscription) await removePushSubscription(subscription.endpoint)
}
