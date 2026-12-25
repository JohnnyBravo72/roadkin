import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import type { InboxEntry } from '../../lib/api/inbox'
import { inboxAge, inboxTarget, inboxText } from './inboxEntry'

const entry = (extra: Partial<InboxEntry>): InboxEntry => ({
  id: 'n1',
  kind: 'rideRemoved',
  at: '2026-12-17T12:00:00Z',
  read: false,
  riderId: null,
  riderName: null,
  avatarPath: null,
  rideId: null,
  destination: 'Sigulda',
  groupId: null,
  sosId: null,
  questId: null,
  note: null,
  ...extra,
})

describe('what an entry opens', () => {
  it('a friend request opens Requests, an accepted one the friend', () => {
    expect(inboxTarget(entry({ kind: 'friendRequest', riderId: 'b1' }))).toBe(
      '/friends?tab=requests',
    )
    expect(inboxTarget(entry({ kind: 'friendAccepted', riderId: 'b1' }))).toBe('/friends/b1')
  })

  it('a ride-out opens only while the rider can see it', () => {
    expect(inboxTarget(entry({ kind: 'ridePlanChanged', rideId: 'r1' }))).toBe('/ride/r1')
    expect(inboxTarget(entry({ kind: 'rideRemoved' }))).toBeNull()
  })

  it("a group becoming more open opens the group's page, which says when and offers Leave", () => {
    expect(inboxTarget(entry({ kind: 'groupOpening', groupId: 'g1' }))).toBe('/groups/g1')
    expect(inboxTarget(entry({ kind: 'groupOpening', groupId: null }))).toBeNull()
  })

  it('an invite opens Invitations; a request, or a request let in, the group', () => {
    expect(inboxTarget(entry({ kind: 'groupInvite', groupId: 'g1' }))).toBe('/groups?tab=invites')
    expect(inboxTarget(entry({ kind: 'groupRequest', groupId: 'g1' }))).toBe('/groups/g1')
    expect(inboxTarget(entry({ kind: 'groupJoined', groupId: 'g1' }))).toBe('/groups/g1')
  })

  it("a moderator's decision about the rider's message opens the group's chat, while they read it", () => {
    expect(inboxTarget(entry({ kind: 'messageRemoved', groupId: 'g1' }))).toBe('/groups/g1/chat')
    expect(inboxTarget(entry({ kind: 'messageRestored', groupId: 'g1' }))).toBe('/groups/g1/chat')
    expect(inboxTarget(entry({ kind: 'messageRemovedKept', groupId: null }))).toBeNull()
  })

  it('one about a direct message opens the chat with the friend, while they read it', () => {
    expect(inboxTarget(entry({ kind: 'directMessageRemoved', riderId: 'f1' }))).toBe(
      '/friends/f1/chat',
    )
    expect(inboxTarget(entry({ kind: 'directMessageRestored', riderId: null }))).toBeNull()
  })

  it('an SOS opens its help screen; being picked, or a no, opens the SOS settings', () => {
    expect(inboxTarget(entry({ kind: 'sosHelp', sosId: 's1' }))).toBe('/help/s1')
    expect(inboxTarget(entry({ kind: 'sosOk', sosId: null }))).toBeNull()
    expect(inboxTarget(entry({ kind: 'safetyFriendAdded' }))).toBe('/settings/sos/alerted-by')
    expect(inboxTarget(entry({ kind: 'safetyFriendOptedOut' }))).toBe('/settings/sos/friends')
  })

  it('a service that is due opens the Garage, where each bike shows its next one (M8 task 4)', () => {
    expect(inboxTarget(entry({ kind: 'serviceDue', destination: 'Honda Africa Twin' }))).toBe(
      '/garage',
    )
  })

  it("a review of the rider's check-ins opens the quest's page (M10 task 5)", () => {
    expect(inboxTarget(entry({ kind: 'checkinApproved', questId: 'q1' }))).toBe('/quests/q1')
    expect(inboxTarget(entry({ kind: 'checkinRejected', questId: null }))).toBeNull()
  })

  it("a friend's challenge opens Quest › Challenges (M11 task 2)", () => {
    expect(inboxTarget(entry({ kind: 'challengeInvite', riderId: 'a1' }))).toBe('/quest/challenges')
  })

  it("a report's outcome opens nothing: asking for another look is in the entry itself", () => {
    expect(inboxTarget(entry({ kind: 'reportActioned' }))).toBeNull()
    expect(inboxTarget(entry({ kind: 'reportDismissed' }))).toBeNull()
  })
})

describe('what an entry says', () => {
  const t = ((key: string, values?: Record<string, string>) =>
    values ? `${key} ${JSON.stringify(values)}` : key) as unknown as TFunction

  it('a rejected review names the quest; the reason is a line of its own, which a push never repeats', () => {
    expect(
      inboxText(
        entry({ kind: 'checkinRejected', destination: 'Liepāja', note: 'Not at the harbour' }),
        t,
      ),
    ).toBe('inbox.checkinRejected {"name":"kin.aRider","destination":"Liepāja"}')
  })
})

describe('how long ago', () => {
  const at = '2026-12-17T12:00:00Z'
  const after = (minutes: number) => inboxAge(at, Date.parse(at) + minutes * 60_000, 'en')

  it('counts minutes, hours, then days', () => {
    expect(after(0)).toBe('now')
    expect(after(5)).toMatch(/^5 min/)
    expect(after(3 * 60 + 59)).toMatch(/^3 hr/)
    expect(after(24 * 60)).toBe('yesterday')
  })

  it("never says the future when the phone's clock is behind", () => {
    expect(after(-10)).toBe('now')
  })
})
