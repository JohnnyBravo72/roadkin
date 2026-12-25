import type { TFunction } from 'i18next'
import {
  friendChatPath,
  groupChatPath,
  helpPath,
  groupPath,
  groupsTabPath,
  kinTabPath,
  paths,
  questPath,
  rideOutPath,
  riderPath,
} from '../../app/paths'
import type { IconName } from '../../components/icons/iconNames'
import type { InboxEntry, InboxKind } from '../../lib/api/inbox'

export const INBOX_ICONS: Record<InboxKind, IconName> = {
  friendRequest: 'users',
  friendAccepted: 'check',
  rideRequest: 'users',
  rideAccepted: 'check',
  ridePlanChanged: 'alert',
  rideCancelled: 'info',
  rideRemoved: 'info',
  contactOptedOut: 'alert',
  accountSuspended: 'alert',
  suspensionLifted: 'check',
  suspensionKept: 'info',
  staffReportNew: 'alert',
  staffReviewAsked: 'info',
  groupOpening: 'groups',
  groupInvite: 'groups',
  groupRequest: 'users',
  groupJoined: 'check',
  groupRide: 'moto',
  groupReset: 'alert',
  groupResetKept: 'info',
  groupResetRestored: 'check',
  reportActioned: 'check',
  reportDismissed: 'info',
  messageRemoved: 'alert',
  messageRemovedKept: 'info',
  messageRestored: 'check',
  directMessageRemoved: 'alert',
  directMessageRemovedKept: 'info',
  directMessageRestored: 'check',
  sosUrgent: 'sos',
  sosHelp: 'sos',
  sosAnswer: 'users',
  sosOk: 'check',
  sosExpired: 'info',
  safetyFriendAdded: 'sos',
  safetyFriendOptedOut: 'info',
  serviceDue: 'wrench',
  checkinApproved: 'check',
  checkinRejected: 'info',
  challengeInvite: 'users',
}

/** One line, e.g. "Anna asks to join: Sigulda". */
export function inboxText(entry: InboxEntry, t: TFunction): string {
  return t(`inbox.${entry.kind}`, {
    name: entry.riderName ?? t('kin.aRider'),
    destination: entry.destination ?? '',
  })
}

/** What tapping it opens, or null when there is nothing left to open. */
export function inboxTarget(entry: InboxEntry): string | null {
  switch (entry.kind) {
    case 'friendRequest':
      return kinTabPath('requests')
    case 'friendAccepted':
      return entry.riderId ? riderPath(entry.riderId) : null
    case 'contactOptedOut':
      return paths.sosContacts
    // Home shows the suspension: why, until when, and the review.
    case 'accountSuspended':
    case 'suspensionKept':
      return paths.home
    case 'suspensionLifted':
      return null
    // What was decided about the rider's report: said in the entry, with Ask for another look.
    case 'reportActioned':
    case 'reportDismissed':
      return null
    case 'staffReportNew':
    case 'staffReviewAsked':
      return paths.admin
    // The group's page; for a moderator's change it says why, and offers a review.
    case 'groupOpening':
    case 'groupRequest':
    case 'groupJoined':
    case 'groupReset':
    case 'groupResetKept':
    case 'groupResetRestored':
      return entry.groupId ? groupPath(entry.groupId) : null
    case 'groupInvite':
      return groupsTabPath('invites')
    // The chat: the writer's message there says why, and offers a review.
    case 'messageRemoved':
    case 'messageRemovedKept':
    case 'messageRestored':
      return entry.groupId ? groupChatPath(entry.groupId) : null
    // An SOS, its answers and its end: the help screen (M6 task 6).
    case 'sosUrgent':
    case 'sosHelp':
    case 'sosAnswer':
    case 'sosOk':
    case 'sosExpired':
      return entry.sosId ? helpPath(entry.sosId) : null
    case 'safetyFriendAdded':
      return paths.sosAlertedBy
    case 'safetyFriendOptedOut':
      return paths.sosFriends
    // A service that is due (M8 task 4): the Garage, where each bike shows its next one.
    case 'serviceDue':
      return paths.garage
    // A review of the rider's check-ins (M10 task 5): the quest's page says where they stand.
    case 'checkinApproved':
    case 'checkinRejected':
      return entry.questId ? questPath(entry.questId) : null
    // A friend's challenge (M11 task 2): Quest › Challenges, where it can be answered.
    case 'challengeInvite':
      return paths.questChallenges
    case 'directMessageRemoved':
    case 'directMessageRemovedKept':
    case 'directMessageRestored':
      return entry.riderId ? friendChatPath(entry.riderId) : null
    default:
      return entry.rideId ? rideOutPath(entry.rideId) : null
  }
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** How long ago, as the rider's language says it: "now", "5 min ago", "3 hr ago", "yesterday". */
export function inboxAge(at: string, now: number, language: string): string {
  const format = new Intl.RelativeTimeFormat(language === 'en' ? 'en-GB' : language, {
    numeric: 'auto',
    style: 'short',
  })
  const ago = Math.max(0, now - Date.parse(at))
  if (ago < MINUTE) return format.format(0, 'second')
  if (ago < HOUR) return format.format(-Math.floor(ago / MINUTE), 'minute')
  if (ago < DAY) return format.format(-Math.floor(ago / HOUR), 'hour')
  return format.format(-Math.floor(ago / DAY), 'day')
}
