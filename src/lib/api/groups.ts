import { supabase } from '../supabase'
import { isSuspended } from './kin'
import { report } from './reports'
import type { ReportReason } from './reports'

/**
 * Groups for members (M7 task 7, RK-204, RK-224, D53, D71; supabase/migrations/*_groups.sql and
 * *_groups_app.sql, docs/ARCHITECTURE.md §4). Membership decides everything in the database: who
 * sees a group, its members and their profiles. A declined or banned rider is never told, so the
 * answers here never say so either. Until M13 task 3 only riders on the tester list who said they
 * are 16 or older may make, find, ask, join or accept (`groupsOpenToMe`).
 */

export const GROUP_REGIONS = ['riga', 'kurzeme', 'zemgale', 'vidzeme', 'latgale', 'latvia'] as const
export type GroupRegion = (typeof GROUP_REGIONS)[number]

export const JOIN_MODES = ['anyone', 'ask', 'invite'] as const
/** Anyone can join (listed, at once), Ask to join (listed; the default), Invite only. */
export type JoinMode = (typeof JOIN_MODES)[number]

export type GroupRole = 'owner' | 'admin' | 'member'

/** Where the signed-in rider stands. A declined or banned request still reads `requested`. */
export type MyGroupStatus = 'member' | 'invited' | 'requested' | null

export const GROUP_NAME_MIN = 3
export const GROUP_NAME_MAX = 40
export const GROUP_DESCRIPTION_MAX = 280

export interface Group {
  id: string
  name: string
  description: string | null
  region: GroupRegion
  members: number
  /** The mode as it applies now. */
  joinMode: JoinMode
  /** A more open mode that applies 24 hours after the owner chose it (D71), and when. */
  pending: { mode: 'anyone' | 'ask'; from: string } | null
  /** Closed by a moderator (task 9), with their reason. */
  closed: boolean
  closedReason: string | null
  myStatus: MyGroupStatus
  /** While the rider is a member. */
  myRole: GroupRole | null
  /** Its photo in the group-photos bucket, or null: the group shows its initials. */
  photoPath: string | null
}

/** One of the rider's own groups; an invite says who sent it, while the rider may see them. */
export interface MyGroup extends Group {
  invitedBy: { id: string; name: string | null } | null
  /** For an owner or admin: the requests waiting for an answer. */
  openRequests: number | null
}

/** One group's page. `askAgainAt`: the rider took a request back and may ask again from then. */
export interface GroupPage extends Group {
  askAgainAt: string | null
}

export interface GroupMember {
  id: string
  displayName: string | null
  handle: string | null
  avatarPath: string | null
  role: GroupRole
  /** Owners and admins also get invites they may see and open requests (task 8). */
  status: 'member' | 'invited' | 'requested'
  joinedAt: string | null
  /** A request: when the rider asked. */
  askedAt: string | null
}

/** What went wrong (keys under groups.errors in the language files). */
export type GroupErrorKey =
  | 'network'
  | 'name'
  | 'nameReserved'
  | 'description'
  | 'region'
  | 'joinMode'
  | 'notReady'
  | 'tooManyOwned'
  | 'tooManyJoined'
  | 'testersOnly'
  | 'age'
  | 'notAdmin'
  | 'notOwner'
  | 'notAllowed'
  | 'notMember'
  | 'closed'
  | 'photo'
  | 'photoRefused'
  | 'suspended'
  | 'unknown'

export type GroupResult<T> = { ok: true; value: T } | { ok: false; error: GroupErrorKey }

const RULES: Record<string, GroupErrorKey> = {
  'group.name': 'name',
  'group.name_reserved': 'nameReserved',
  'group.description': 'description',
  'group.region': 'region',
  'group.join_mode': 'joinMode',
  'group.not_ready': 'notReady',
  'group.too_many_owned': 'tooManyOwned',
  'group.too_many_joined': 'tooManyJoined',
  'group.testers_only': 'testersOnly',
  'group.age': 'age',
  // Owners and admins (task 8): the rider's role changed meanwhile, or the group closed.
  'group.not_admin': 'notAdmin',
  'group.not_owner': 'notOwner',
  'group.not_allowed': 'notAllowed',
  'group.not_member': 'notMember',
  'group.closed': 'closed',
  // The photo isn't one the owner just put in their folder (task 9).
  'group.photo': 'photo',
}

function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  if (error instanceof TypeError) return true
  const text = String((error as { message?: unknown } | null)?.message ?? '')
  return /failed to fetch|networkerror|load failed|network request failed/i.test(text)
}

function failure(error: unknown): { ok: false; error: GroupErrorKey } {
  if (isNetworkError(error)) return { ok: false, error: 'network' }
  if (isSuspended(error)) return { ok: false, error: 'suspended' }
  const message = String((error as { message?: unknown } | null)?.message ?? '')
  return { ok: false, error: RULES[message] ?? 'unknown' }
}

async function run<T>(
  call: () => PromiseLike<{ data: T | null; error: unknown }>,
): Promise<GroupResult<T | null>> {
  try {
    const { data, error } = await call()
    if (error) return failure(error)
    return { ok: true, value: data }
  } catch (error) {
    return failure(error)
  }
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return allowed.includes(value as T) ? (value as T) : null
}

/** A row as the group functions return it. The generated types don't know what may be null. */
interface GroupRow {
  id: string
  name: string
  description: string | null
  region: string
  members: number | null
  join_mode: string
  pending_join_mode: string | null
  pending_from: string | null
  status?: string | null
  closed_reason?: string | null
  my_status: string | null
  my_role?: string | null
  photo_path?: string | null
}

function toGroup(row: GroupRow): Group {
  const pendingMode = oneOf(row.pending_join_mode, ['anyone', 'ask'] as const)
  return {
    id: row.id,
    name: row.name,
    description: row.description || null,
    region: oneOf(row.region, GROUP_REGIONS) ?? 'latvia',
    members: row.members ?? 0,
    joinMode: oneOf(row.join_mode, JOIN_MODES) ?? 'invite',
    pending: pendingMode && row.pending_from ? { mode: pendingMode, from: row.pending_from } : null,
    closed: row.status === 'closed',
    closedReason: row.closed_reason ?? null,
    myStatus: oneOf(row.my_status, ['member', 'invited', 'requested'] as const),
    myRole: oneOf(row.my_role, ['owner', 'admin', 'member'] as const),
    photoPath: row.photo_path ?? null,
  }
}

/** Whether the rider may make, find and join groups yet (Home shows the row only then). */
export async function groupsOpenToMe(): Promise<GroupResult<boolean>> {
  const result = await run(() => supabase().rpc('groups_open_to_me'))
  return result.ok ? { ok: true, value: result.value === true } : result
}

/** The rider's groups, invites and requests: groups they are in first, then by name. */
export async function myGroups(): Promise<GroupResult<MyGroup[]>> {
  const result = await run(() => supabase().rpc('my_groups'))
  if (!result.ok) return result
  return {
    ok: true,
    value: (
      (result.value ?? []) as (GroupRow & {
        invited_by: string | null
        invited_by_name: string | null
        open_requests: number | null
      })[]
    ).map((row) => ({
      ...toGroup(row),
      invitedBy: row.invited_by ? { id: row.invited_by, name: row.invited_by_name } : null,
      openRequests: row.open_requests ?? null,
    })),
  }
}

/** Listed groups (Anyone can join, Ask to join) by a part of the name and a region; 50 at most. */
export async function findGroups(
  query: string,
  region: GroupRegion | null,
): Promise<GroupResult<Group[]>> {
  const result = await run(() =>
    supabase().rpc('find_groups', {
      query: query.trim() || undefined,
      in_region: region ?? undefined,
    }),
  )
  if (!result.ok) return result
  return { ok: true, value: ((result.value ?? []) as GroupRow[]).map(toGroup) }
}

/** One group, or null when it isn't there for this rider (whatever the reason). */
export async function groupPage(groupId: string): Promise<GroupResult<GroupPage | null>> {
  const result = await run(() => supabase().rpc('group_page', { group_id: groupId }))
  if (!result.ok) return result
  const row = ((result.value ?? []) as (GroupRow & { ask_again_at: string | null })[])[0]
  return { ok: true, value: row ? { ...toGroup(row), askAgainAt: row.ask_again_at } : null }
}

/** Who is in it: owner, admins, then by when they joined. Members only. */
export async function groupMembers(groupId: string): Promise<GroupResult<GroupMember[]>> {
  const result = await run(() => supabase().rpc('group_member_list', { group_id: groupId }))
  if (!result.ok) return result
  return {
    ok: true,
    value: (
      (result.value ?? []) as {
        rider_id: string
        display_name: string | null
        handle: string | null
        avatar_path: string | null
        role: string
        status: string
        joined_at: string | null
        asked_at: string | null
      }[]
    ).map((row) => ({
      id: row.rider_id,
      displayName: row.display_name,
      handle: row.handle,
      avatarPath: row.avatar_path,
      role: oneOf(row.role, ['owner', 'admin', 'member'] as const) ?? 'member',
      status: oneOf(row.status, ['member', 'invited', 'requested'] as const) ?? 'member',
      joinedAt: row.joined_at,
      askedAt: row.asked_at,
    })),
  }
}

export interface NewGroup {
  name: string
  description: string
  region: GroupRegion
  joinMode: JoinMode
}

/** Makes a group; the rider owns it. Its id. */
export async function createGroup(group: NewGroup): Promise<GroupResult<string>> {
  const result = await run(() =>
    supabase().rpc('create_group', {
      name: group.name,
      // The database keeps an empty one as none.
      description: group.description.trim(),
      region: group.region,
      join_mode: group.joinMode,
    }),
  )
  if (!result.ok) return result
  return result.value ? { ok: true, value: result.value } : { ok: false, error: 'unknown' }
}

/**
 * What joining, asking, answering an invite or leaving came to. Never "declined" or "banned":
 * such a rider's request just looks open (D71).
 */
export type GroupAnswer =
  | 'joined'
  | 'requested'
  | 'invited'
  | 'alreadyMember'
  | 'unavailable'
  | 'notReady'
  | 'limit'
  | 'dailyLimit'
  | 'full'
  | 'tooSoon'
  | 'declined'
  | 'notInvited'
  | 'left'
  | 'withdrawn'
  | 'notMember'

export interface GroupAnswerWithDate {
  answer: GroupAnswer
  /** After taking a request back, or asking too soon: when the rider may ask again. */
  askAgainAt: string | null
}

const ANSWERS: Record<string, GroupAnswer> = {
  joined: 'joined',
  requested: 'requested',
  invited: 'invited',
  already_member: 'alreadyMember',
  unavailable: 'unavailable',
  not_ready: 'notReady',
  limit: 'limit',
  daily_limit: 'dailyLimit',
  full: 'full',
  too_soon: 'tooSoon',
  declined: 'declined',
  not_invited: 'notInvited',
  left: 'left',
  withdrawn: 'withdrawn',
  not_member: 'notMember',
}

function answerOf(value: unknown): GroupAnswer | null {
  return ANSWERS[String(value)] ?? null
}

async function plain(
  call: () => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<GroupResult<GroupAnswerWithDate>> {
  const result = await run(call)
  if (!result.ok) return result
  const answer = answerOf(result.value)
  return answer
    ? { ok: true, value: { answer, askAgainAt: null } }
    : { ok: false, error: 'unknown' }
}

async function dated(
  call: () => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<GroupResult<GroupAnswerWithDate>> {
  const result = await run(call)
  if (!result.ok) return result
  const row = ((result.value ?? []) as { result: string; ask_again_at: string | null }[])[0]
  const answer = row ? answerOf(row.result) : null
  return answer
    ? { ok: true, value: { answer, askAgainAt: row.ask_again_at } }
    : { ok: false, error: 'unknown' }
}

/** Anyone can join: in at once. */
export function joinGroup(groupId: string) {
  return plain(() => supabase().rpc('join_group', { group_id: groupId }))
}

/** Ask to join: an owner or admin answers. */
export function askToJoin(groupId: string) {
  return dated(() => supabase().rpc('ask_to_join', { group_id: groupId }))
}

export function answerGroupInvite(groupId: string, accept: boolean) {
  return plain(() => supabase().rpc('answer_group_invite', { group_id: groupId, accept }))
}

/** Leaves, or takes a request back. Nobody is told. An owner passes the group on. */
export function leaveGroup(groupId: string) {
  return dated(() => supabase().rpc('leave_group', { group_id: groupId }))
}

/**
 * Report group (RK-223): about its owner, with its name, description and photo as they are now,
 * and which part is wrong, if one is (task 9).
 */
export function reportGroup(
  groupId: string,
  reason: ReportReason,
  note: string,
  part: 'name' | 'description' | 'photo' | null = null,
) {
  return report(() =>
    supabase().rpc('report_group', {
      grp: groupId,
      reason,
      note: note.trim() || undefined,
      part: part ?? undefined,
    }),
  )
}

/** A group a block would end a place in: the rider's own ('me') or the other rider's ('them'). */
export interface GroupABlockEnds {
  groupId: string
  name: string
  whoLeaves: 'me' | 'them'
}

/**
 * Before a block (the owner's change of 18 Dec 2026): groups the rider is in that the other owns,
 * and groups the rider owns that the other is in. A block with a group's owner ends the place.
 */
export async function groupsABlockEnds(riderId: string): Promise<GroupResult<GroupABlockEnds[]>> {
  const result = await run(() => supabase().rpc('groups_a_block_ends', { rider: riderId }))
  if (!result.ok) return result
  return {
    ok: true,
    value: ((result.value ?? []) as { group_id: string; name: string; who_leaves: string }[]).map(
      (row) => ({
        groupId: row.group_id,
        name: row.name,
        whoLeaves: row.who_leaves === 'them' ? 'them' : 'me',
      }),
    ),
  }
}

// ---------- owners and admins (task 8) ----------

/** What an owner's or admin's action came to. */
export type AdminAnswer =
  | 'joined'
  | 'declined'
  | 'notPending'
  | 'limit'
  | 'full'
  | 'invited'
  | 'alreadyMember'
  | 'asked'
  | 'dailyLimit'
  | 'unavailable'
  | 'removed'
  | 'banned'
  | 'notMember'
  | 'done'
  | 'tooManyAdmins'
  | 'notReady'

const ADMIN_ANSWERS: Record<string, AdminAnswer> = {
  joined: 'joined',
  declined: 'declined',
  not_pending: 'notPending',
  limit: 'limit',
  full: 'full',
  invited: 'invited',
  already_member: 'alreadyMember',
  asked: 'asked',
  daily_limit: 'dailyLimit',
  unavailable: 'unavailable',
  removed: 'removed',
  banned: 'banned',
  not_member: 'notMember',
  done: 'done',
  too_many_admins: 'tooManyAdmins',
  not_ready: 'notReady',
}

async function admin(
  call: () => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<GroupResult<AdminAnswer>> {
  const result = await run(call)
  if (!result.ok) return result
  const answer = ADMIN_ANSWERS[String(result.value)]
  return answer ? { ok: true, value: answer } : { ok: false, error: 'unknown' }
}

/** Accept or decline a request. Declining tells nobody: the request just looks open. */
export function answerJoinRequest(groupId: string, riderId: string, accept: boolean) {
  return admin(() =>
    supabase().rpc('answer_join_request', { group_id: groupId, rider: riderId, accept }),
  )
}

/** Invite a friend. The owner and admins always; any member while the group is listed. */
export function inviteToGroup(groupId: string, riderId: string) {
  return admin(() => supabase().rpc('invite_to_group', { group_id: groupId, rider: riderId }))
}

/** Remove a member or cancel an invite; with `ban`, they can't ask again. Nobody is told. */
export function removeFromGroup(groupId: string, riderId: string, ban: boolean) {
  return admin(() =>
    supabase().rpc('remove_from_group', { group_id: groupId, rider: riderId, ban }),
  )
}

/** The owner makes a member an admin (at most 5), or an admin a member again. */
export function setGroupRole(groupId: string, riderId: string, role: 'admin' | 'member') {
  return admin(() => supabase().rpc('set_group_role', { group_id: groupId, rider: riderId, role }))
}

/** The owner hands the group over; they stay on as an admin. */
export function handOverGroup(groupId: string, riderId: string) {
  return admin(() => supabase().rpc('hand_over_group', { group_id: groupId, rider: riderId }))
}

/**
 * The owner changes who can get in. A less open mode applies now; a more open one tells every
 * member now and applies 24 hours later (D71), at `appliesAt`.
 */
export async function setJoinMode(
  groupId: string,
  mode: JoinMode,
): Promise<GroupResult<{ result: 'applied' | 'pending'; appliesAt: string | null }>> {
  const result = await run(() =>
    supabase().rpc('set_join_mode', { group_id: groupId, join_mode: mode }),
  )
  if (!result.ok) return result
  const row = ((result.value ?? []) as { result: string; applies_at: string | null }[])[0]
  if (!row || (row.result !== 'applied' && row.result !== 'pending')) {
    return { ok: false, error: 'unknown' }
  }
  return { ok: true, value: { result: row.result, appliesAt: row.applies_at } }
}

// ---------- name, description and photo (task 9) ----------

/** The owner renames the group and says what it is about, with the rules of create_group. */
export async function editGroup(
  groupId: string,
  name: string,
  description: string,
): Promise<GroupResult<null>> {
  const result = await run(() =>
    supabase().rpc('edit_group', { group_id: groupId, name, description: description.trim() }),
  )
  return result.ok ? { ok: true, value: null } : result
}

/** The owner points the group at a photo just put in their folder, or at none. */
export async function setGroupPhoto(
  groupId: string,
  path: string | null,
): Promise<GroupResult<null>> {
  const result = await run(() =>
    // Null takes the photo down. The function has no default, so the key must be sent.
    supabase().rpc('set_group_photo', { group_id: groupId, path: path as string }),
  )
  return result.ok ? { ok: true, value: null } : result
}

// ---------- a moderator's reset, for the owner (task 9) ----------

export interface GroupReset {
  id: string
  part: 'name' | 'description' | 'photo'
  reason: string
  at: string
  reviewAskedAt: string | null
  reviewAnswer: 'kept' | 'restored' | null
}

/** The resets of a group the rider owns, from the last 30 days, newest first. */
export async function myGroupResets(groupId: string): Promise<GroupResult<GroupReset[]>> {
  const result = await run(() => supabase().rpc('my_group_resets', { group_id: groupId }))
  if (!result.ok) return result
  return {
    ok: true,
    value: (
      (result.value ?? []) as {
        id: string
        part: string
        reason: string
        created_at: string
        review_asked_at: string | null
        review_answer: string | null
      }[]
    ).map((row) => ({
      id: row.id,
      part: oneOf(row.part, ['name', 'description', 'photo'] as const) ?? 'name',
      reason: row.reason,
      at: row.created_at,
      reviewAskedAt: row.review_asked_at,
      reviewAnswer: oneOf(row.review_answer, ['kept', 'restored'] as const),
    })),
  }
}

/** Once a reset, with a note. 'already': asked before; 'none': not the owner's any more. */
export async function askGroupResetReview(
  resetId: string,
  note: string,
): Promise<GroupResult<'sent' | 'already' | 'none'>> {
  const result = await run(() =>
    supabase().rpc('ask_group_reset_review', { reset: resetId, note: note.trim() || undefined }),
  )
  if (!result.ok) return result
  const answer = oneOf(result.value, ['sent', 'already', 'none'] as const)
  return answer ? { ok: true, value: answer } : { ok: false, error: 'unknown' }
}
