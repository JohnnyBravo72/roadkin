import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake Supabase client: the test sets what each function answers.
const client = { rpc: vi.fn() }
vi.mock('../supabase', () => ({ supabase: () => client }))

const api = await import('./groups')

const answer = (data: unknown) => ({ data, error: null })
const refused = (message: string) => ({ data: null, error: { message, code: '22023' } })

const ROW = {
  id: 'g1',
  name: 'Gaujas līkumi',
  description: '',
  region: 'vidzeme',
  members: 12,
  join_mode: 'ask',
  pending_join_mode: 'anyone',
  pending_from: '2027-01-15T10:00:00Z',
  status: 'active',
  closed_reason: null,
  my_status: 'invited',
  my_role: null,
}

beforeEach(() => {
  client.rpc.mockReset()
})

describe('reading groups', () => {
  it('reads a group as the app shows it, with the change still waiting', async () => {
    client.rpc.mockResolvedValue(answer([{ ...ROW, invited_by: 'a1', invited_by_name: 'Alise' }]))
    const result = await api.myGroups()
    expect(result).toEqual({
      ok: true,
      value: [
        {
          id: 'g1',
          name: 'Gaujas līkumi',
          description: null,
          region: 'vidzeme',
          members: 12,
          joinMode: 'ask',
          pending: { mode: 'anyone', from: '2027-01-15T10:00:00Z' },
          closed: false,
          closedReason: null,
          myStatus: 'invited',
          myRole: null,
          photoPath: null,
          invitedBy: { id: 'a1', name: 'Alise' },
          openRequests: null,
        },
      ],
    })
  })

  it("names nobody for an invite whose sender the rider can't see", async () => {
    client.rpc.mockResolvedValue(answer([{ ...ROW, invited_by: null, invited_by_name: null }]))
    const result = await api.myGroups()
    expect(result.ok && result.value[0].invitedBy).toBeNull()
  })

  it('asks Find for a name and a region, and leaves out what is empty', async () => {
    client.rpc.mockResolvedValue(answer([]))
    await api.findGroups('  līkumi ', 'vidzeme')
    expect(client.rpc).toHaveBeenLastCalledWith('find_groups', {
      query: 'līkumi',
      in_region: 'vidzeme',
    })
    await api.findGroups('   ', null)
    expect(client.rpc).toHaveBeenLastCalledWith('find_groups', {
      query: undefined,
      in_region: undefined,
    })
  })

  it("says a group isn't there, whatever the reason", async () => {
    client.rpc.mockResolvedValue(answer([]))
    expect(await api.groupPage('g1')).toEqual({ ok: true, value: null })
  })

  it('is open to the rider only when the database says so', async () => {
    client.rpc.mockResolvedValue(answer(false))
    expect(await api.groupsOpenToMe()).toEqual({ ok: true, value: false })
    client.rpc.mockResolvedValue(answer(true))
    expect(await api.groupsOpenToMe()).toEqual({ ok: true, value: true })
  })
})

describe('joining and leaving', () => {
  it('reads each answer, and when the rider may ask again', async () => {
    client.rpc.mockResolvedValue(answer('not_ready'))
    expect(await api.joinGroup('g1')).toEqual({
      ok: true,
      value: { answer: 'notReady', askAgainAt: null },
    })
    client.rpc.mockResolvedValue(
      answer([{ result: 'too_soon', ask_again_at: '2027-01-17T10:00:00Z' }]),
    )
    expect(await api.askToJoin('g1')).toEqual({
      ok: true,
      value: { answer: 'tooSoon', askAgainAt: '2027-01-17T10:00:00Z' },
    })
    client.rpc.mockResolvedValue(
      answer([{ result: 'withdrawn', ask_again_at: '2027-01-17T10:00:00Z' }]),
    )
    expect(await api.leaveGroup('g1')).toEqual({
      ok: true,
      value: { answer: 'withdrawn', askAgainAt: '2027-01-17T10:00:00Z' },
    })
  })

  it("treats an answer it doesn't know as something that went wrong", async () => {
    client.rpc.mockResolvedValue(answer('declined_quietly'))
    expect(await api.joinGroup('g1')).toEqual({ ok: false, error: 'unknown' })
  })
})

describe('creating a group', () => {
  it("turns the database's rules into the form's messages", async () => {
    for (const [message, error] of [
      ['group.name_reserved', 'nameReserved'],
      ['group.not_ready', 'notReady'],
      ['group.too_many_owned', 'tooManyOwned'],
      ['group.testers_only', 'testersOnly'],
      ['account.suspended', 'suspended'],
      ['something.else', 'unknown'],
    ] as const) {
      client.rpc.mockResolvedValue(refused(message))
      expect(
        await api.createGroup({ name: 'Ab', description: '', region: 'riga', joinMode: 'ask' }),
      ).toEqual({ ok: false, error })
    }
  })

  it('sends the group and answers its id', async () => {
    client.rpc.mockResolvedValue(answer('g9'))
    expect(
      await api.createGroup({
        name: 'Nakts pūces',
        description: '  ',
        region: 'latgale',
        joinMode: 'invite',
      }),
    ).toEqual({ ok: true, value: 'g9' })
    expect(client.rpc).toHaveBeenLastCalledWith('create_group', {
      name: 'Nakts pūces',
      description: '',
      region: 'latgale',
      join_mode: 'invite',
    })
  })
})

describe('Report group', () => {
  it('reports the group by its id', async () => {
    client.rpc.mockResolvedValue(answer('sent'))
    expect(await api.reportGroup('g1', 'spam', ' A rude name ')).toEqual({
      ok: true,
      value: 'sent',
    })
    expect(client.rpc).toHaveBeenLastCalledWith('report_group', {
      grp: 'g1',
      reason: 'spam',
      note: 'A rude name',
    })
  })
})

describe('owners and admins', () => {
  it('reads what each action came to', async () => {
    client.rpc.mockResolvedValue(answer('not_pending'))
    expect(await api.answerJoinRequest('g1', 'r1', true)).toEqual({ ok: true, value: 'notPending' })
    expect(client.rpc).toHaveBeenLastCalledWith('answer_join_request', {
      group_id: 'g1',
      rider: 'r1',
      accept: true,
    })
    client.rpc.mockResolvedValue(answer('too_many_admins'))
    expect(await api.setGroupRole('g1', 'r1', 'admin')).toEqual({
      ok: true,
      value: 'tooManyAdmins',
    })
    client.rpc.mockResolvedValue(answer('banned'))
    expect(await api.removeFromGroup('g1', 'r1', true)).toEqual({ ok: true, value: 'banned' })
    expect(client.rpc).toHaveBeenLastCalledWith('remove_from_group', {
      group_id: 'g1',
      rider: 'r1',
      ban: true,
    })
  })

  it('says when a more open mode applies', async () => {
    client.rpc.mockResolvedValue(
      answer([{ result: 'pending', applies_at: '2027-01-15T10:00:00Z' }]),
    )
    expect(await api.setJoinMode('g1', 'anyone')).toEqual({
      ok: true,
      value: { result: 'pending', appliesAt: '2027-01-15T10:00:00Z' },
    })
  })

  it("says it when the rider's role changed meanwhile", async () => {
    client.rpc.mockResolvedValue(refused('group.not_owner'))
    expect(await api.handOverGroup('g1', 'r1')).toEqual({ ok: false, error: 'notOwner' })
  })

  it('counts the requests waiting for an owner or admin', async () => {
    client.rpc.mockResolvedValue(
      answer([
        {
          ...ROW,
          my_status: 'member',
          my_role: 'owner',
          invited_by: null,
          invited_by_name: null,
          open_requests: 2,
        },
      ]),
    )
    const result = await api.myGroups()
    expect(result.ok && result.value[0].openRequests).toBe(2)
  })
})
