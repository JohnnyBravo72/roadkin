import { describe, expect, it } from 'vitest'
import type { Group, GroupMember } from '../../lib/api/groups'
import { groupInitials, joinWayOf, mayInvite, mayManage } from './groupText'

const group = (extra: Partial<Group>): Group => ({
  id: 'g1',
  name: 'Gaujas līkumi',
  description: null,
  region: 'vidzeme',
  members: 3,
  joinMode: 'ask',
  pending: null,
  closed: false,
  closedReason: null,
  myStatus: null,
  myRole: null,
  photoPath: null,
  ...extra,
})

describe("a group's initials", () => {
  it('takes the first letters of two words, or two of one word', () => {
    expect(groupInitials('Gaujas līkumi')).toBe('GL')
    expect(groupInitials('  ērgļu   ligzda  braucēji ')).toBe('ĒL')
    expect(groupInitials('Solo')).toBe('SO')
    expect(groupInitials('Ночные совы')).toBe('НС')
  })
})

describe('the way into a group', () => {
  it('follows the mode as it applies now', () => {
    expect(joinWayOf(group({ joinMode: 'anyone' }))).toBe('join')
    expect(joinWayOf(group({ joinMode: 'ask' }))).toBe('ask')
    expect(joinWayOf(group({ joinMode: 'invite' }))).toBeNull()
  })

  it('is the invite for an invited rider, and nothing for one already in or asking', () => {
    expect(joinWayOf(group({ joinMode: 'invite', myStatus: 'invited' }))).toBe('accept')
    expect(joinWayOf(group({ myStatus: 'member' }))).toBeNull()
    expect(joinWayOf(group({ myStatus: 'requested' }))).toBeNull()
  })

  it('is nothing for a group a moderator closed', () => {
    expect(joinWayOf(group({ closed: true, myStatus: 'invited' }))).toBeNull()
  })
})

describe('what an owner or admin may do', () => {
  const member = (extra: Partial<GroupMember>): GroupMember => ({
    id: 'm1',
    displayName: 'Mārcis',
    handle: null,
    avatarPath: null,
    role: 'member',
    status: 'member',
    joinedAt: null,
    askedAt: null,
    ...extra,
  })

  it('the owner manages anyone but themselves; an admin only members', () => {
    const owner = group({ myStatus: 'member', myRole: 'owner' })
    const admin = group({ myStatus: 'member', myRole: 'admin' })
    expect(mayManage(owner, member({ role: 'admin' }), 'o1')).toBe(true)
    expect(mayManage(owner, member({ id: 'o1', role: 'owner' }), 'o1')).toBe(false)
    expect(mayManage(admin, member({}), 'a1')).toBe(true)
    expect(mayManage(admin, member({ role: 'admin' }), 'a1')).toBe(false)
    expect(mayManage(admin, member({ role: 'owner' }), 'a1')).toBe(false)
    expect(mayManage(group({ myStatus: 'member', myRole: 'member' }), member({}), 'x')).toBe(false)
  })

  it('members invite only while the group is listed; owners and admins always', () => {
    expect(mayInvite(group({ myStatus: 'member', myRole: 'member', joinMode: 'ask' }))).toBe(true)
    expect(mayInvite(group({ myStatus: 'member', myRole: 'member', joinMode: 'invite' }))).toBe(
      false,
    )
    expect(mayInvite(group({ myStatus: 'member', myRole: 'admin', joinMode: 'invite' }))).toBe(true)
    expect(mayInvite(group({ myStatus: 'invited', joinMode: 'anyone' }))).toBe(false)
    expect(mayInvite(group({ myStatus: 'member', myRole: 'owner', closed: true }))).toBe(false)
  })
})
