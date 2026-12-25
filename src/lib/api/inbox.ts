import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'

/**
 * The inbox behind Home's bell (RK-212; supabase/migrations/*_notifications.sql,
 * docs/ARCHITECTURE.md §4). The database writes the entries and leaves out what no longer stands
 * (an answered or withdrawn request, an ended friendship, a block). The app only shows them.
 */

const KINDS = {
  friend_request: 'friendRequest',
  friend_accepted: 'friendAccepted',
  ride_request: 'rideRequest',
  ride_accepted: 'rideAccepted',
  ride_plan_changed: 'ridePlanChanged',
  ride_cancelled: 'rideCancelled',
  ride_removed: 'rideRemoved',
  contact_opted_out: 'contactOptedOut',
  account_suspended: 'accountSuspended',
  suspension_lifted: 'suspensionLifted',
  suspension_kept: 'suspensionKept',
  staff_report_new: 'staffReportNew',
  staff_review_asked: 'staffReviewAsked',
  group_opening: 'groupOpening',
  group_invite: 'groupInvite',
  group_request: 'groupRequest',
  group_joined: 'groupJoined',
  group_ride: 'groupRide',
  group_reset: 'groupReset',
  group_reset_kept: 'groupResetKept',
  group_reset_restored: 'groupResetRestored',
  report_actioned: 'reportActioned',
  report_dismissed: 'reportDismissed',
  message_removed: 'messageRemoved',
  message_removed_kept: 'messageRemovedKept',
  message_restored: 'messageRestored',
  direct_message_removed: 'directMessageRemoved',
  direct_message_removed_kept: 'directMessageRemovedKept',
  direct_message_restored: 'directMessageRestored',
  sos_urgent: 'sosUrgent',
  sos_help: 'sosHelp',
  sos_answer: 'sosAnswer',
  sos_ok: 'sosOk',
  sos_expired: 'sosExpired',
  safety_friend_added: 'safetyFriendAdded',
  safety_friend_opted_out: 'safetyFriendOptedOut',
  service_due: 'serviceDue',
  checkin_approved: 'checkinApproved',
  checkin_rejected: 'checkinRejected',
  challenge_invite: 'challengeInvite',
} as const

export type InboxKind = (typeof KINDS)[keyof typeof KINDS]

export interface InboxEntry {
  id: string
  kind: InboxKind
  at: string
  read: boolean
  /** The other rider, on the kinds that name one. */
  riderId: string | null
  riderName: string | null
  avatarPath: string | null
  /** The ride-out, while the rider can open it. */
  rideId: string | null
  /**
   * On a ride-out, its destination; on a group's entry, the group's name; on a service, the bike's;
   * on a review of check-ins, the quest's title.
   */
  destination: string | null
  /** The group, on a group's entry (M7 task 7). */
  groupId: string | null
  /** The SOS, on an SOS's entry (M6 task 6). */
  sosId: string | null
  /** The quest, on a review of its check-ins (M10 task 5). */
  questId: string | null
  /** Why the check-ins weren't counted, in the moderator's words. In the inbox only, never pushed. */
  note: string | null
}

/** A row as it comes. The generated types don't know that these can be null. */
interface InboxRow {
  id: string
  kind: string
  created_at: string
  read_at: string | null
  rider_id: string | null
  display_name: string | null
  avatar_path: string | null
  ride_out_id: string | null
  destination_name: string | null
  group_id?: string | null
  sos_id?: string | null
  quest_id?: string | null
  note?: string | null
}

/** The rider's inbox, newest first. Kinds this version of the app doesn't know are left out. */
export async function myInbox(): Promise<KinApiResult<InboxEntry[]>> {
  const result = await call(() => supabase().rpc('my_notifications'))
  if (!result.ok) return result
  return {
    ok: true,
    value: ((result.value ?? []) as InboxRow[]).flatMap((row): InboxEntry[] => {
      const kind = (KINDS as Record<string, InboxKind | undefined>)[row.kind]
      if (!kind) return []
      return [
        {
          id: row.id,
          kind,
          at: row.created_at,
          read: row.read_at !== null,
          riderId: row.rider_id,
          riderName: row.display_name,
          avatarPath: row.avatar_path,
          rideId: row.ride_out_id,
          destination: row.destination_name,
          groupId: row.group_id ?? null,
          sosId: row.sos_id ?? null,
          questId: row.quest_id ?? null,
          note: row.note ?? null,
        },
      ]
    }),
  }
}

/** How many entries are unread, or null when the question failed. */
export async function unreadInbox(): Promise<number | null> {
  const result = await call(() => supabase().rpc('my_unread_notifications'))
  return result.ok ? (result.value ?? 0) : null
}

/** Marks one entry read, or all of them. The rider's open apps hear of it. */
export async function markInboxRead(entryId?: string): Promise<KinApiResult<number>> {
  const result = await call(() =>
    supabase().rpc('mark_notifications_read', entryId ? { notification: entryId } : {}),
  )
  return result.ok ? { ok: true, value: result.value ?? 0 } : result
}
