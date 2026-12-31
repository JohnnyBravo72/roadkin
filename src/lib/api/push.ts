import { APP_ADDRESS, type PhoneSubscription } from '../../features/push/appPhone'
import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'

/** Push in the database (RK-206, RK-122; supabase/migrations/*_push.sql, ARCHITECTURE.md §4). */

/** Which kinds are pushed. The inbox gets them all. */
export interface PushChoices {
  friends: boolean
  rideOuts: boolean
  /** Invitations, requests and, later, group rides and chat. A group opening up always comes. */
  groups: boolean
  /** Service reminders, once something is due (M8 task 4). */
  garage: boolean
  /** While riding, everything but safety alerts waits (RK-123). */
  onlySafetyWhileRiding: boolean
}

/** Saves this phone for the signed-in rider, with the language its notifications come in. */
export async function savePushSubscription(
  subscription: PhoneSubscription,
  language: string,
): Promise<boolean> {
  const { endpoint, keys } = subscription.toJSON()
  if (!endpoint || !keys?.p256dh || !keys.auth) return false
  const phone = { p256dh: keys.p256dh, auth: keys.auth, language }
  if (endpoint.startsWith(APP_ADDRESS)) {
    const token = endpoint.slice(APP_ADDRESS.length)
    return (await call(() => supabase().rpc('save_app_push', { token, ...phone }))).ok
  }
  const args = { endpoint, ...phone }
  return (await call(() => supabase().rpc('save_push_subscription', args))).ok
}

/** How many phones get the signed-in rider's notifications (for staff: whether reports reach them). */
export async function myPushPhones(): Promise<KinApiResult<number>> {
  const result = await call(() => supabase().rpc('my_push_phones'))
  return result.ok ? { ok: true, value: Number(result.value ?? 0) } : result
}

/** Forgets this phone. */
export async function removePushSubscription(endpoint: string): Promise<boolean> {
  return (await call(() => supabase().rpc('remove_push_subscription', { endpoint }))).ok
}

export async function pushChoices(): Promise<KinApiResult<PushChoices>> {
  const result = await call<{
    friends: boolean
    ride_outs: boolean
    groups: boolean
    garage: boolean
    only_safety_while_riding: boolean
  }>(() =>
    supabase()
      .from('notification_prefs')
      .select('friends, ride_outs, groups, garage, only_safety_while_riding')
      .maybeSingle(),
  )
  if (!result.ok) return result
  // No row yet: everything is on.
  return {
    ok: true,
    value: {
      friends: result.value?.friends ?? true,
      rideOuts: result.value?.ride_outs ?? true,
      groups: result.value?.groups ?? true,
      garage: result.value?.garage ?? true,
      onlySafetyWhileRiding: result.value?.only_safety_while_riding ?? true,
    },
  }
}

export async function savePushChoices(
  riderId: string,
  choices: PushChoices,
): Promise<KinApiResult<null>> {
  return call(() =>
    supabase().from('notification_prefs').upsert({
      rider_id: riderId,
      friends: choices.friends,
      ride_outs: choices.rideOuts,
      groups: choices.groups,
      garage: choices.garage,
      only_safety_while_riding: choices.onlySafetyWhileRiding,
    }),
  )
}
