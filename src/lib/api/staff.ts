import { supabase } from '../supabase'
import { call, failure, type KinApiResult } from './kin'

/**
 * Staff (RK-190, D24; supabase/migrations/*_staff.sql). The database decides everything: a role
 * counts only in a session signed in with the second factor. What is here only picks the screen.
 */
export type StaffRole = 'admin' | 'moderator'

/** The signed-in rider's own role, or null. Asked without the second factor: it opens nothing. */
export async function myStaffRole(): Promise<KinApiResult<StaffRole | null>> {
  const result = await call(() => supabase().rpc('my_staff_role'))
  if (!result.ok) return result
  const role = result.value as string | null
  return { ok: true, value: role === 'admin' || role === 'moderator' ? role : null }
}

/** The code counts for 12 hours from when it was typed (D80); the database checks the same. */
export const CODE_LASTS_MS = 12 * 60 * 60 * 1000

/**
 * Where this session stands: a code typed less than 12 hours ago (`until` it runs out), a code to
 * type (`again`: one was typed, longer ago), or no authenticator app yet.
 */
export type SecondFactor =
  | { status: 'done'; until: number }
  | { status: 'code'; factorId: string; again: boolean }
  | { status: 'setUp' }

/** When this session last typed the code, from its token (milliseconds; 0: never). */
function codeTypedAt(methods: readonly unknown[]): number {
  let at = 0
  for (const entry of methods) {
    if (typeof entry !== 'object' || entry === null) continue
    const { method, timestamp } = entry as { method?: unknown; timestamp?: unknown }
    if ((method === 'totp' || method === 'mfa/totp') && typeof timestamp === 'number') {
      at = Math.max(at, timestamp * 1000)
    }
  }
  return at
}

export async function secondFactor(now = Date.now()): Promise<KinApiResult<SecondFactor>> {
  try {
    const { mfa } = supabase().auth
    const level = await mfa.getAuthenticatorAssuranceLevel()
    if (level.error) return failure(level.error)
    const until = codeTypedAt(level.data.currentAuthenticationMethods) + CODE_LASTS_MS
    const withCode = level.data.currentLevel === 'aal2'
    if (withCode && until > now) return { ok: true, value: { status: 'done', until } }
    const factors = await mfa.listFactors()
    if (factors.error) return failure(factors.error)
    // Only finished ones are in `totp`.
    const factor = factors.data.totp[0]
    return {
      ok: true,
      value: factor
        ? { status: 'code', factorId: factor.id, again: withCode }
        : { status: 'setUp' },
    }
  } catch (error) {
    return failure(error)
  }
}

/** What the authenticator app needs. Secret: shown once, never kept, logged or sent by us. */
export interface NewFactor {
  factorId: string
  uri: string
  secret: string
}

export async function startSecondFactor(): Promise<KinApiResult<NewFactor>> {
  try {
    const { mfa } = supabase().auth
    // One that was started and never finished would stand in the way.
    const factors = await mfa.listFactors()
    if (factors.error) return failure(factors.error)
    for (const factor of factors.data.all) {
      if (factor.status !== 'verified') await mfa.unenroll({ factorId: factor.id })
    }
    const { data, error } = await mfa.enroll({ factorType: 'totp', friendlyName: 'RoadKin' })
    if (error) return failure(error)
    return { ok: true, value: { factorId: data.id, uri: data.totp.uri, secret: data.totp.secret } }
  } catch (error) {
    return failure(error)
  }
}

export type CodeAnswer = 'ok' | 'wrong' | 'wait' | 'network' | 'unknown'

/** Sends the six digits. Right: this session has the second factor from now on. */
export async function sendSecondFactor(factorId: string, code: string): Promise<CodeAnswer> {
  try {
    const { error } = await supabase().auth.mfa.challengeAndVerify({ factorId, code })
    if (!error) return 'ok'
    if (error.code === 'mfa_verification_failed' || error.code === 'mfa_challenge_expired') {
      return 'wrong'
    }
    if (error.status === 429) return 'wait'
    return failure(error).error === 'network' ? 'network' : 'unknown'
  } catch (error) {
    return failure(error).error === 'network' ? 'network' : 'unknown'
  }
}

/** One line of the audit log. Admins with the second factor get them, nobody else any. */
export interface AuditEntry {
  id: number
  at: string
  /** Null: SQL on the dashboard, a job, or a deleted account. */
  actorId: string | null
  /** 'view': a moderator opened a reported photo (M9b, D83); the report is the row. */
  action: 'insert' | 'update' | 'delete' | 'view'
  table: string
  rowId: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}

export const AUDIT_PAGE = 50

/** The newest entries, or those older than `beforeId`. */
export async function auditLog(beforeId?: number): Promise<KinApiResult<AuditEntry[]>> {
  const result = await call(() => {
    const query = supabase()
      .from('admin_audit_log')
      .select('id, at, actor_id, action, table_name, row_id, before, after')
      .order('id', { ascending: false })
      .limit(AUDIT_PAGE)
    return beforeId === undefined ? query : query.lt('id', beforeId)
  })
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      id: row.id,
      at: row.at,
      actorId: row.actor_id,
      action: row.action as AuditEntry['action'],
      table: row.table_name,
      rowId: row.row_id,
      before: row.before as AuditEntry['before'],
      after: row.after as AuditEntry['after'],
    })),
  }
}

/**
 * Whether groups and chat are open to every signed-in rider who is 16 or older (the project
 * owner's OK of 22 Dec 2026); off, only riders on the tester list. Admins only, with the code.
 */
export async function groupsForEveryone(): Promise<KinApiResult<boolean>> {
  const result = await call(() => supabase().rpc('groups_for_everyone'))
  return result.ok ? { ok: true, value: result.value === true } : result
}

/** Turns it on or off; answers whether it is on now. */
export async function setGroupsForEveryone(on: boolean): Promise<KinApiResult<boolean>> {
  const result = await call(() => supabase().rpc('set_groups_for_everyone', { is_on: on }))
  return result.ok ? { ok: true, value: result.value === true } : result
}

/** Whether every rider can record rides (D93); off, only admins. Admins only, with the code. */
export async function recordForEveryone(): Promise<KinApiResult<boolean>> {
  const result = await call(() => supabase().rpc('record_for_everyone'))
  return result.ok ? { ok: true, value: result.value === true } : result
}

/** Turns it on or off; answers whether it is on now. */
export async function setRecordForEveryone(on: boolean): Promise<KinApiResult<boolean>> {
  const result = await call(() => supabase().rpc('set_record_for_everyone', { is_on: on }))
  return result.ok ? { ok: true, value: result.value === true } : result
}

/** Where location pins and photos can be switched on and off (M9b, D83). */
export type ChatExtrasPlace = 'direct' | 'groups'

/** Whether pins and photos are on in direct messages and in groups. Admins only, with the code. */
export async function chatExtrasSwitches(): Promise<
  KinApiResult<Record<ChatExtrasPlace, boolean>>
> {
  const result = await call(() => supabase().rpc('chat_extras_switches'))
  if (!result.ok) return result
  const row = (result.value as { direct?: boolean; groups?: boolean }[] | null)?.[0]
  return { ok: true, value: { direct: row?.direct === true, groups: row?.groups === true } }
}

/** Turns pins and photos on or off in one place; answers whether they are on there now. */
export async function setChatExtras(
  place: ChatExtrasPlace,
  on: boolean,
): Promise<KinApiResult<boolean>> {
  const result = await call(() => supabase().rpc('set_chat_extras', { place, is_on: on }))
  return result.ok ? { ok: true, value: result.value === true } : result
}

/** What was changed about these rows (a quest and its checkpoints), newest first, at most 50. */
export async function auditFor(rowIds: string[]): Promise<KinApiResult<AuditEntry[]>> {
  if (rowIds.length === 0) return { ok: true, value: [] }
  const result = await call(() =>
    supabase()
      .from('admin_audit_log')
      .select('id, at, actor_id, action, table_name, row_id, before, after')
      .in('row_id', rowIds)
      .order('id', { ascending: false })
      .limit(AUDIT_PAGE),
  )
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      id: row.id,
      at: row.at,
      actorId: row.actor_id,
      action: row.action as AuditEntry['action'],
      table: row.table_name,
      rowId: row.row_id,
      before: row.before as AuditEntry['before'],
      after: row.after as AuditEntry['after'],
    })),
  }
}
