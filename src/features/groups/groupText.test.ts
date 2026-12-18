import { describe, expect, it } from 'vitest'
import type { Group } from '../../lib/api/groups'
import { groupInitials, joinWayOf } from './groupText'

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
