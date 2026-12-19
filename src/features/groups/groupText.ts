import type { TFunction } from 'i18next'
import type { Group, GroupMember } from '../../lib/api/groups'

/**
 * A group's initials for its badge while it has no photo (D71; the photo comes with task 9): the
 * first letters of its first two words, or the first two letters of a one-word name.
 */
export function groupInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters =
    words.length > 1
      ? [words[0], words[1]].map((word) => [...word][0])
      : [...(words[0] ?? '')].slice(0, 2)
  return letters.join('').toLocaleUpperCase()
}

/**
 * The change still waiting, as the join and invite screens say it (D71): "This group becomes open
 * to anyone on 15 January". Null when nothing waits.
 */
export function pendingText(
  group: Pick<Group, 'pending'>,
  t: TFunction,
  date: (iso: string) => string,
) {
  if (!group.pending) return null
  return t(`groups.pending.${group.pending.mode}`, { date: date(group.pending.from) })
}

/** "12 members · Vidzeme". */
export function groupFacts(group: Pick<Group, 'members' | 'region'>, t: TFunction): string {
  return `${t('groups.members', { count: group.members })} · ${t(`groups.regions.${group.region}`)}`
}

/** Join at once (Anyone can join), ask (Ask to join), or accept an invite. */
export type JoinWay = 'join' | 'ask' | 'accept'

/** The way in this group offers the rider now, if any. */
export function joinWayOf(group: Group): JoinWay | null {
  if (group.closed) return null
  if (group.myStatus === 'invited') return 'accept'
  if (group.myStatus !== null) return null
  return group.joinMode === 'anyone' ? 'join' : group.joinMode === 'ask' ? 'ask' : null
}

/** Whether the signed-in owner or admin may act on this member: admins never on the owner or admins. */
export function mayManage(group: Group, member: GroupMember, riderId: string): boolean {
  if (member.id === riderId || member.status !== 'member') return false
  if (group.myRole === 'owner') return true
  return group.myRole === 'admin' && member.role === 'member'
}

/** Whether the rider may invite: the owner and admins always, members while the group is listed. */
export function mayInvite(group: Group): boolean {
  if (group.closed || group.myStatus !== 'member') return false
  if (group.myRole === 'owner' || group.myRole === 'admin') return true
  return group.joinMode !== 'invite'
}
