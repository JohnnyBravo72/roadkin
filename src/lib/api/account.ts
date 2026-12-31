import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js'
import { forgetPushChoice } from '../../features/push/thisPhone'
import { supabase } from '../supabase'
import { signOut } from './auth'
import { forgetAllAvatars } from './profile'

/**
 * Account deletion (RK-027): the Edge Function delete-account deletes the signed-in rider's
 * files, profile and sign-in (supabase/functions/delete-account, docs/ARCHITECTURE.md §6).
 * This device then forgets the session and the photos it kept.
 */

/** What the function needs to hear (CONFIRMATION in its handler.ts). */
export const DELETE_CONFIRMATION = 'delete my account'

/**
 * What went wrong, as a key in the language files: 'network' and 'unknown' under
 * deleteAccount.errors (the account is still there); 'sessionEnded' when the server no longer
 * accepts this session (the account may already be gone), and this device is signed out.
 */
export type DeleteAccountErrorKey = 'network' | 'unknown' | 'sessionEnded'

export type DeleteAccountResult = { ok: true } | { ok: false; error: DeleteAccountErrorKey }

export async function deleteMyAccount(): Promise<DeleteAccountResult> {
  let error: unknown
  try {
    ;({ error } = await supabase().functions.invoke('delete-account', {
      body: { confirm: DELETE_CONFIRMATION },
    }))
  } catch (thrown) {
    error = thrown
  }

  if (!error) {
    await forgetThisDevice()
    return { ok: true }
  }
  if (error instanceof FunctionsHttpError && statusOf(error) === 401) {
    await forgetThisDevice()
    return { ok: false, error: 'sessionEnded' }
  }
  if (
    error instanceof FunctionsFetchError ||
    error instanceof FunctionsRelayError ||
    error instanceof TypeError
  ) {
    return { ok: false, error: 'network' }
  }
  return { ok: false, error: 'unknown' }
}

/**
 * True for the last active admin, whose account can't be deleted (the database refuses, before any
 * file goes). Unknown counts as no: the deletion itself still says so.
 */
export async function amILastAdmin(): Promise<boolean> {
  try {
    const { data } = await supabase().rpc('am_i_last_admin')
    return data === true
  } catch {
    return false
  }
}

/** The HTTP status of the function's answer (supabase-js keeps the response as the context). */
function statusOf(error: FunctionsHttpError): number | null {
  const status: unknown = (error.context as { status?: unknown } | null)?.status
  return typeof status === 'number' ? status : null
}

/** Signs this device out (works offline) and drops the photos kept for this visit, and whose phone it was. */
async function forgetThisDevice() {
  forgetPushChoice()
  await signOut('local')
  forgetAllAvatars()
}
