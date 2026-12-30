import { supabase } from '../supabase'

/**
 * Kin links (RK-155; supabase/migrations/*_kin_links.sql, docs/ARCHITECTURE.md §5): invites by
 * link or code, looking at one, accepting, the Kin list and removing Kin. Everything goes
 * through the database's functions; the database decides whether a code works and counts
 * failed tries (looking and accepting share 10 an hour).
 */

/** What a code means to the rider (the database's answer, in the app's words). */
export type KinCodeResult = 'ok' | 'alreadyKin' | 'own' | 'invalid' | 'tooManyTries'

/** The rider who sent an invite, as the code shows them (no photo before they are Kin). */
export interface KinInviter {
  id: string
  displayName: string | null
  bikeModel: string | null
}

export interface KinCodeAnswer {
  result: KinCodeResult
  /** With 'ok' and 'alreadyKin'. */
  inviter: KinInviter | null
}

/** An opened invite: as a code's answer, or Kin at once ('kin'). */
export interface KinInviteOpened {
  result: KinCodeResult | 'kin'
  inviter: KinInviter | null
}

export interface KinInvite {
  code: string
  expiresAt: string
}

export interface Kin {
  id: string
  displayName: string | null
  avatarPath: string | null
  bikeModel: string | null
  kinSince: string
}

/** What went wrong (keys under kin.errors in the language files). */
/**
 * suspended: the rider's account is suspended (account.suspended), so this can't be done now. age:
 * they haven't said they are 16 or older yet (account.age). staff: only an admin suspends staff, and
 * never the last admin.
 */
export type KinErrorKey = 'network' | 'suspended' | 'age' | 'staff' | 'unknown'

export type KinApiResult<T> = { ok: true; value: T } | { ok: false; error: KinErrorKey }

const RESULTS: Record<string, KinCodeResult> = {
  ok: 'ok',
  already_kin: 'alreadyKin',
  own: 'own',
  invalid: 'invalid',
  too_many_tries: 'tooManyTries',
}

function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  if (error instanceof TypeError) return true
  const text = String((error as { message?: unknown } | null)?.message ?? '')
  return /failed to fetch|networkerror|load failed|network request failed/i.test(text)
}

const messageOf = (error: unknown) => String((error as { message?: unknown } | null)?.message ?? '')

/** Refusals any function may give, whatever was asked (supabase/migrations/*_who_may_change.sql). */
const REFUSALS: Partial<Record<string, KinErrorKey>> = {
  'account.suspended': 'suspended',
  'account.age': 'age',
  'moderation.staff': 'staff',
  'staff.last_admin': 'staff',
}

/** The database's refusal to a suspended rider (supabase/migrations/*_moderation.sql). */
export const isSuspended = (error: unknown) =>
  (error as { message?: unknown } | null)?.message === 'account.suspended'

export const failure = (error: unknown): { ok: false; error: KinErrorKey } => ({
  ok: false,
  error: isNetworkError(error) ? 'network' : (REFUSALS[messageOf(error)] ?? 'unknown'),
})

/** For screens with their own words for only these three. */
export const plainError = (error: KinErrorKey): 'network' | 'suspended' | 'unknown' =>
  error === 'network' || error === 'suspended' ? error : 'unknown'

/** Runs one database call: its data, or what went wrong (also for the other Kin modules). */
export async function call<T>(run: () => PromiseLike<{ data: T | null; error: unknown }>) {
  try {
    const { data, error } = await run()
    if (error) return failure(error)
    return { ok: true as const, value: data }
  } catch (error) {
    return failure(error)
  }
}

interface CodeRow {
  result: string
  rider_id: string | null
  display_name: string | null
  bike_model: string | null
}

function toAnswer(rows: CodeRow[] | null): KinApiResult<KinCodeAnswer> {
  const row = rows?.[0]
  const result = row ? RESULTS[row.result] : undefined
  if (!row || !result) return { ok: false, error: 'unknown' }
  return {
    ok: true,
    value: {
      result,
      inviter: row.rider_id
        ? { id: row.rider_id, displayName: row.display_name, bikeModel: row.bike_model }
        : null,
    },
  }
}

/** A new invite. The code is shown once: the database keeps only its hash. */
export async function createKinInvite(): Promise<KinApiResult<KinInvite>> {
  const answer = await call(() => supabase().rpc('create_kin_invite'))
  if (!answer.ok) return answer
  const row = answer.value?.[0]
  return row
    ? { ok: true, value: { code: row.code, expiresAt: row.expires_at } }
    : { ok: false, error: 'unknown' }
}

/** Who sent this code. A code that doesn't work counts as a failed try. */
export async function peekKinInvite(code: string): Promise<KinApiResult<KinCodeAnswer>> {
  const answer = await call(() => supabase().rpc('peek_kin_invite', { code }))
  return answer.ok ? toAnswer(answer.value) : answer
}

/**
 * Opens an invite (decision T): it becomes the inviter's request, waiting for the rider like any
 * other ('ok'), or makes them Kin at once if the rider had asked the inviter already ('kin').
 * Counts toward the same 10 tries an hour as looking.
 */
export async function openKinInvite(code: string): Promise<KinApiResult<KinInviteOpened>> {
  const answer = await call(() => supabase().rpc('open_kin_invite', { code }))
  if (!answer.ok) return answer
  const row = answer.value?.[0]
  if (row?.result === 'kin') {
    return {
      ok: true,
      value: {
        result: 'kin',
        inviter: row.rider_id
          ? { id: row.rider_id, displayName: row.display_name, bikeModel: row.bike_model }
          : null,
      },
    }
  }
  return toAnswer(answer.value)
}

/** My Kin, newest first. */
export async function listMyKin(): Promise<KinApiResult<Kin[]>> {
  const answer = await call(() => supabase().rpc('my_kin'))
  if (!answer.ok) return answer
  return {
    ok: true,
    value: (answer.value ?? []).map((row) => ({
      id: row.rider_id,
      displayName: row.display_name,
      avatarPath: row.avatar_path,
      bikeModel: row.bike_model,
      kinSince: row.kin_since,
    })),
  }
}

/** Ends the Kin link with this rider, for both. Resolves true also if there was none left. */
export async function removeKin(riderId: string): Promise<KinApiResult<true>> {
  const answer = await call(() => supabase().rpc('remove_kin', { rider: riderId }))
  return answer.ok ? { ok: true, value: true } : answer
}
