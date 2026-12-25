import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'
import type { ReportReason } from './reports'

/**
 * Moderation (RK-108, RK-225, D55; supabase/migrations/*_moderation.sql and *_moderation_queue.sql).
 * The database decides who may moderate (a moderator with the second factor who isn't suspended),
 * never shows a moderator their own case, and never shows who reported. The app only shows it.
 */

/** The rider's own suspension now. `until` null: for good. */
export interface MySuspension {
  reason: string
  until: string | null
  from: string
  reviewAskedAt: string | null
  /** How the review went, once a moderator answered it. */
  reviewAnswer: 'kept' | 'lifted' | null
}

export async function mySuspension(): Promise<KinApiResult<MySuspension | null>> {
  const result = await call(() => supabase().rpc('my_suspension'))
  if (!result.ok) return result
  const row = result.value?.[0]
  if (!row) return { ok: true, value: null }
  return {
    ok: true,
    value: {
      reason: row.reason,
      until: row.until,
      from: row.from_at,
      reviewAskedAt: row.review_asked_at,
      reviewAnswer:
        row.review_answer === 'kept' || row.review_answer === 'lifted' ? row.review_answer : null,
    },
  }
}

/** 'already': asked before, once per suspension. 'none': not suspended any more. */
export type ReviewAnswer = 'sent' | 'already' | 'none'

export async function askReview(note: string): Promise<KinApiResult<ReviewAnswer>> {
  const result = await call(() => supabase().rpc('ask_review', { note: note.trim() || undefined }))
  if (!result.ok) return result
  const answer = result.value
  return answer === 'sent' || answer === 'already' || answer === 'none'
    ? { ok: true, value: answer }
    : { ok: false, error: 'unknown' }
}

/** What was reported, as it was then. Only what the report functions keep. */
export interface ReportEvidence {
  displayName?: string
  handle?: string
  destination?: string
  rideNote?: string
  departsAt?: string
  /** A reported group's name and description then (M7 task 7). */
  groupName?: string
  groupDescription?: string
  /** Its photo then, and the part reported (task 9). */
  groupPhoto?: string
  groupPart?: GroupPart
  /** A reported message, and it with the five before it that the reporter could read (task 12). */
  messageId?: number
  messages?: ReportedMessage[]
}

/** What a reported message was (M9b, D83): a pin's place and a photo's file are never in the copy. */
export type ReportedKind = 'text' | 'pin' | 'photo'

/** One message as it was reported. */
export interface ReportedMessage {
  id: number
  sender: string | null
  /** Null for a pin or a photo. */
  body: string | null
  kind: ReportedKind
  at: string
}

function kindOf(value: unknown): ReportedKind {
  return value === 'pin' || value === 'photo' ? value : 'text'
}

/** A part of a group a report names and a moderator may reset (task 9). */
export type GroupPart = 'name' | 'description' | 'photo'
export const GROUP_PARTS: readonly GroupPart[] = ['name', 'description', 'photo']

export type ReportContext = 'profile' | 'rideOut' | 'group' | 'message' | 'other'

/** One open report in the queue. */
export interface QueuedReport {
  id: string
  at: string
  context: ReportContext
  reason: ReportReason
  /** The reporter's own words. */
  note: string | null
  evidence: ReportEvidence
  riderId: string
  riderName: string | null
  riderHandle: string | null
  /** About the same rider: open reports (this one too), handled before, suspended before. */
  openReports: number
  handledReports: number
  suspensions: number
  suspended: boolean
  /** While suspended; null: for good. */
  suspendedUntil: string | null
  /** The reporter disagreed and asked for another look: their words, and what was decided. */
  review: {
    askedAt: string
    note: string | null
    earlier: 'actioned' | 'dismissed'
    byMe: boolean
  } | null
}

const REASONS: readonly ReportReason[] = [
  'spam',
  'harassment',
  'illegal',
  'fake',
  'unsafe',
  'other',
]

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined)

function toEvidence(raw: unknown): ReportEvidence {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    displayName: text(value.display_name),
    handle: text(value.handle),
    destination: text(value.destination_name),
    rideNote: text(value.note),
    departsAt: text(value.departs_at),
    groupName: text(value.group_name),
    groupDescription: text(value.group_description),
    groupPhoto: text(value.group_photo),
    groupPart: GROUP_PARTS.find((part) => part === value.group_part),
    messageId: typeof value.message_id === 'number' ? value.message_id : undefined,
    messages: Array.isArray(value.messages) ? value.messages.flatMap(toReportedMessage) : undefined,
  }
}

function toReportedMessage(raw: unknown): ReportedMessage[] {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const body = text(value.body) ?? null
  const kind = kindOf(value.kind)
  const at = text(value.at)
  if (typeof value.id !== 'number' || !at || (kind === 'text' && !body)) return []
  return [{ id: value.id, sender: text(value.sender) ?? null, body, kind, at }]
}

export async function moderationQueue(): Promise<KinApiResult<QueuedReport[]>> {
  const result = await call(() => supabase().rpc('moderation_queue'))
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      id: row.id,
      at: row.created_at,
      context:
        row.context === 'profile'
          ? 'profile'
          : row.context === 'ride_out'
            ? 'rideOut'
            : row.context === 'group'
              ? 'group'
              : row.context === 'message'
                ? 'message'
                : 'other',
      reason: REASONS.includes(row.reason as ReportReason) ? (row.reason as ReportReason) : 'other',
      note: row.note,
      evidence: toEvidence(row.evidence),
      riderId: row.rider_id,
      riderName: row.display_name,
      riderHandle: row.handle,
      openReports: row.open_reports,
      handledReports: row.handled_reports,
      suspensions: row.suspensions,
      suspended: row.suspended,
      suspendedUntil: row.suspended_until,
      review: row.review_asked_at
        ? {
            askedAt: row.review_asked_at,
            note: row.review_note,
            earlier: row.earlier_status === 'actioned' ? 'actioned' : 'dismissed',
            byMe: row.decided_by_me === true,
          }
        : null,
    })),
  }
}

/** How long: 1, 7 or 30 days, or null for good. */
export const SUSPENSION_DAYS = [1, 7, 30, null] as const
export type SuspensionDays = (typeof SUSPENSION_DAYS)[number]

/** 'notOpen': another moderator handled it meanwhile. */
export type ModerateAnswer = 'done' | 'notOpen'

async function moderate(args: {
  report: string
  action: 'dismiss' | 'suspend'
  reason?: string
  days?: number
}): Promise<KinApiResult<ModerateAnswer>> {
  const result = await call(() => supabase().rpc('moderate', args))
  if (!result.ok) return result
  if (result.value === 'done') return { ok: true, value: 'done' }
  if (result.value === 'not_open') return { ok: true, value: 'notOpen' }
  return { ok: false, error: 'unknown' }
}

export function dismissReport(report: string) {
  return moderate({ report, action: 'dismiss' })
}

/** The reason is shown to the rider. */
export function suspendRider(report: string, reason: string, days: SuspensionDays) {
  return moderate({ report, action: 'suspend', reason: reason.trim(), days: days ?? undefined })
}

/** A running suspension, as moderators see it. */
export interface RunningSuspension {
  id: string
  riderId: string
  riderName: string | null
  riderHandle: string | null
  from: string
  until: string | null
  reason: string
  /** This moderator made the decision: a review is better left to another one. */
  mine: boolean
  reviewAskedAt: string | null
  reviewNote: string | null
  reviewAnswer: 'kept' | 'lifted' | null
}

export async function runningSuspensions(): Promise<KinApiResult<RunningSuspension[]>> {
  const result = await call(() => supabase().rpc('moderation_suspensions'))
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      id: row.id,
      riderId: row.rider_id,
      riderName: row.display_name,
      riderHandle: row.handle,
      from: row.from_at,
      until: row.until,
      reason: row.reason,
      mine: row.mine,
      reviewAskedAt: row.review_asked_at,
      reviewNote: row.review_note,
      reviewAnswer:
        row.review_answer === 'kept' || row.review_answer === 'lifted' ? row.review_answer : null,
    })),
  }
}

/** Whether a review still waits for an answer. */
export const reviewWaiting = (suspension: RunningSuspension) =>
  suspension.reviewAskedAt !== null && suspension.reviewAnswer === null

/** 'notWaiting': answered meanwhile, or the suspension ended. */
export async function answerReview(
  suspension: string,
  lift: boolean,
): Promise<KinApiResult<'done' | 'notWaiting'>> {
  const result = await call(() => supabase().rpc('answer_review', { suspension, lift }))
  if (!result.ok) return result
  if (result.value === 'done') return { ok: true, value: 'done' }
  if (result.value === 'not_waiting') return { ok: true, value: 'notWaiting' }
  return { ok: false, error: 'unknown' }
}

/** Ends a rider's suspension early. False: there was none any more. */
export async function liftSuspension(rider: string): Promise<KinApiResult<boolean>> {
  const result = await call(() => supabase().rpc('lift_suspension', { rider }))
  return result.ok ? { ok: true, value: result.value === true } : result
}

// ---------- a group's name, description or photo (task 9) ----------

/** 'notOpen': handled meanwhile; 'gone': the group is. */
export async function resetGroupDetail(
  report: string,
  part: GroupPart,
  reason: string,
): Promise<KinApiResult<'done' | 'notOpen' | 'gone'>> {
  const result = await call(() =>
    supabase().rpc('reset_group_detail', { report, part, reason: reason.trim() }),
  )
  if (!result.ok) return result
  if (result.value === 'done') return { ok: true, value: 'done' }
  if (result.value === 'not_open') return { ok: true, value: 'notOpen' }
  if (result.value === 'gone') return { ok: true, value: 'gone' }
  return { ok: false, error: 'unknown' }
}

/** A reset whose group's owner asked for a review. */
export interface GroupResetReview {
  id: string
  groupId: string
  groupName: string
  part: GroupPart
  /** What the reset replaced: the name, the description or the photo's path. */
  before: string | null
  reason: string
  at: string
  askedAt: string
  note: string | null
  /** This moderator made the reset: a review is better left to another one. */
  mine: boolean
}

export async function groupResetReviews(): Promise<KinApiResult<GroupResetReview[]>> {
  const result = await call(() => supabase().rpc('moderation_group_resets'))
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      id: row.id,
      groupId: row.group_id,
      groupName: row.group_name,
      part: GROUP_PARTS.find((part) => part === row.part) ?? 'name',
      before: row.before,
      reason: row.reason,
      at: row.created_at,
      askedAt: row.review_asked_at,
      note: row.review_note,
      mine: row.mine === true,
    })),
  }
}

/** Keep the reset, or put back what it replaced. 'notAsked': answered meanwhile. */
export async function answerGroupResetReview(
  reset: string,
  restore: boolean,
): Promise<KinApiResult<'kept' | 'restored' | 'notAsked'>> {
  const result = await call(() => supabase().rpc('answer_group_reset_review', { reset, restore }))
  if (!result.ok) return result
  if (result.value === 'kept' || result.value === 'restored')
    return { ok: true, value: result.value }
  if (result.value === 'not_asked') return { ok: true, value: 'notAsked' }
  return { ok: false, error: 'unknown' }
}

/**
 * Deletes a reported message with a reason its writer sees (task 12, part 3). 'notOpen': handled
 * meanwhile; 'gone': deleted already.
 */
export async function deleteReportedMessage(
  report: string,
  reason: string,
): Promise<KinApiResult<'done' | 'notOpen' | 'gone'>> {
  const result = await call(() =>
    supabase().rpc('delete_reported_message', { report, reason: reason.trim() }),
  )
  if (!result.ok) return result
  if (result.value === 'done') return { ok: true, value: 'done' }
  if (result.value === 'not_open') return { ok: true, value: 'notOpen' }
  if (result.value === 'gone') return { ok: true, value: 'gone' }
  return { ok: false, error: 'unknown' }
}

/** A deleted message whose writer asked for a review. */
export interface MessageRemovalReview {
  id: string
  groupName: string | null
  riderId: string
  riderName: string | null
  riderHandle: string | null
  /** The message as it was reported; null when the report has gone, and for a pin or a photo. */
  body: string | null
  /** A removed photo can be put back while its report holds it (M9b, D83). */
  kind: ReportedKind
  reportId: string | null
  reason: string
  at: string
  askedAt: string
  note: string | null
  /** This moderator deleted it: a review is better left to another one. */
  mine: boolean
}

export async function messageRemovalReviews(): Promise<KinApiResult<MessageRemovalReview[]>> {
  const result = await call(() => supabase().rpc('moderation_message_removals'))
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      id: row.id,
      groupName: row.group_name,
      riderId: row.rider_id,
      riderName: row.display_name,
      riderHandle: row.handle,
      body: row.body,
      kind: kindOf(row.kind),
      reportId: row.report_id ?? null,
      reason: row.reason,
      at: row.created_at,
      askedAt: row.review_asked_at,
      note: row.review_note,
      mine: row.mine === true,
    })),
  }
}

/** Opening a reported photo: its address on this phone, or why not (M9b, D83). */
export type OpenedPhoto =
  { ok: true; url: string } | { ok: false; error: 'none' | 'network' | 'forbidden' | 'unknown' }

/**
 * Opens the photo a report holds (the project owner's rules of 24 Dec 2026): the reported-photo
 * Edge Function writes the opening to the audit log and answers with a link valid for 60 seconds;
 * the photo is fetched once from it without being kept by the browser (no-store), and the app's
 * offline cache never holds it. The caller revokes the address when the photo is closed.
 */
export function openReportedPhoto(report: string): Promise<OpenedPhoto> {
  return openHeldPhoto({ report })
}

/**
 * Opens a flagged check-in's photo for its review (M10 task 5), the same way: in the audit log,
 * and through a 60-second link the app doesn't keep.
 */
export function openCheckinPhoto(checkin: string): Promise<OpenedPhoto> {
  return openHeldPhoto({ checkin })
}

async function openHeldPhoto(body: { report: string } | { checkin: string }): Promise<OpenedPhoto> {
  let link: string
  try {
    const { data, error } = await supabase().functions.invoke('reported-photo', { body })
    if (error) {
      const status = Number((error as { context?: { status?: unknown } }).context?.status ?? 0)
      if (status === 404) return { ok: false, error: 'none' }
      if (status === 401 || status === 403) return { ok: false, error: 'forbidden' }
      if (status === 0) return { ok: false, error: 'network' }
      return { ok: false, error: 'unknown' }
    }
    const url = (data as { url?: unknown } | null)?.url
    if (typeof url !== 'string') return { ok: false, error: 'unknown' }
    link = url
  } catch {
    return { ok: false, error: 'network' }
  }
  try {
    const response = await fetch(link, { cache: 'no-store', credentials: 'omit' })
    if (!response.ok) return { ok: false, error: 'unknown' }
    return { ok: true, url: URL.createObjectURL(await response.blob()) }
  } catch {
    return { ok: false, error: 'network' }
  }
}

/**
 * Keep it deleted, or put it back as it was reported. 'gone': no copy to put back, so kept;
 * 'notAsked': answered meanwhile.
 */
export async function answerMessageRemovalReview(
  removal: string,
  restore: boolean,
): Promise<KinApiResult<'kept' | 'restored' | 'gone' | 'notAsked'>> {
  const result = await call(() =>
    supabase().rpc('answer_message_removal_review', { removal, restore }),
  )
  if (!result.ok) return result
  if (result.value === 'kept' || result.value === 'restored' || result.value === 'gone')
    return { ok: true, value: result.value }
  if (result.value === 'not_asked') return { ok: true, value: 'notAsked' }
  return { ok: false, error: 'unknown' }
}
