import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake Supabase client: the test sets what each function answers.
const client = { rpc: vi.fn() }
vi.mock('../supabase', () => ({ supabase: () => client }))

const api = await import('./kinRequests')

const BRUNO = '00000000-0000-4000-8000-0000000000b1'
const answer = (data: unknown) => ({ data, error: null })
const refused = (message: string) => ({ data: null, error: { message, code: 'P0001' } })
const cardRow = (relationship: string, canRequest = false) => ({
  rider_id: BRUNO,
  handle: 'bruno.k',
  display_name: 'Bruno',
  avatar_path: null,
  bike_model: 'MT-07',
  relationship,
  can_request: canRequest,
})

beforeEach(() => {
  client.rpc.mockReset()
})

describe('Friends requests API', () => {
  it('reads a typed @handle the way the database compares it', () => {
    expect(api.handleQuery('  @Bruno.K ')).toBe('bruno.k')
    expect(api.handleQuery('bruno')).toBe('bruno')
  })

  it("turns the database's relationships into the app's words", async () => {
    const cases = [
      ['self', 'self'],
      ['blocked', 'blocked'],
      ['kin', 'kin'],
      ['asks_you', 'asksYou'],
      ['requested', 'requested'],
      ['none', 'none'],
      ['something new', 'none'],
    ] as const
    for (const [database, app] of cases) {
      client.rpc.mockResolvedValueOnce(answer([cardRow(database)]))
      const result = await api.riderProfile(BRUNO)
      expect(result.ok && result.value?.relationship).toBe(app)
    }
    expect(client.rpc).toHaveBeenCalledWith('rider_profile', { rider: BRUNO })
  })

  it('passes on the @handle a rider was found by, and reads "not available" as null', async () => {
    client.rpc.mockResolvedValueOnce(answer([cardRow('none', true)]))
    expect(await api.riderProfile(BRUNO, 'bruno.k')).toEqual({
      ok: true,
      value: {
        id: BRUNO,
        handle: 'bruno.k',
        displayName: 'Bruno',
        avatarPath: null,
        bikeModel: 'MT-07',
        relationship: 'none',
        canRequest: true,
      },
    })
    expect(client.rpc).toHaveBeenCalledWith('rider_profile', {
      rider: BRUNO,
      found_with: 'bruno.k',
    })
    client.rpc.mockResolvedValueOnce(answer([]))
    expect(await api.riderProfile(BRUNO)).toEqual({ ok: true, value: null })
  })

  it('searches, and says when the searches are used up or the query is too short', async () => {
    client.rpc.mockResolvedValueOnce(
      answer([cardRow('none', true), { ...cardRow('none'), rider_id: null }]),
    )
    const found = await api.searchRiders('bru')
    expect(found.ok && found.value.map((card) => card.handle)).toEqual(['bruno.k'])
    expect(client.rpc).toHaveBeenCalledWith('search_riders', { query: 'bru' })

    client.rpc.mockResolvedValueOnce(refused('kin.too_many_searches'))
    expect(await api.searchRiders('bru')).toEqual({ ok: false, error: 'tooManySearches' })
    client.rpc.mockResolvedValueOnce(refused('kin.query'))
    expect(await api.searchRiders('b')).toEqual({ ok: false, error: 'tooShort' })
    client.rpc.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await api.searchRiders('bru')).toEqual({ ok: false, error: 'network' })
  })

  it("turns the answers to a request into the app's words", async () => {
    const cases = [
      ['requested', 'requested'],
      ['kin', 'kin'],
      ['already_kin', 'alreadyKin'],
      ['already_requested', 'alreadyRequested'],
      ['daily_limit', 'dailyLimit'],
      ['unavailable', 'unavailable'],
    ] as const
    for (const [database, app] of cases) {
      client.rpc.mockResolvedValueOnce(answer([{ result: database, ask_again_at: null }]))
      expect(await api.sendKinRequest(BRUNO)).toEqual({ ok: true, value: { result: app } })
    }
    expect(client.rpc).toHaveBeenCalledWith('send_kin_request', { rider: BRUNO })

    client.rpc.mockResolvedValueOnce(
      answer([{ result: 'wait', ask_again_at: '2027-01-04T10:00:00Z' }]),
    )
    expect(await api.sendKinRequest(BRUNO, 'bruno.k')).toEqual({
      ok: true,
      value: { result: 'wait', askAgainAt: '2027-01-04T10:00:00Z' },
    })
    expect(client.rpc).toHaveBeenLastCalledWith('send_kin_request', {
      rider: BRUNO,
      found_with: 'bruno.k',
    })

    client.rpc.mockResolvedValueOnce(answer([{ result: 'something new', ask_again_at: null }]))
    expect(await api.sendKinRequest(BRUNO)).toEqual({ ok: false, error: 'unknown' })
  })

  it('accepts and declines', async () => {
    client.rpc.mockResolvedValueOnce(answer('kin'))
    expect(await api.answerKinRequest(BRUNO, true)).toEqual({ ok: true, value: 'kin' })
    expect(client.rpc).toHaveBeenCalledWith('answer_kin_request', { sender: BRUNO, accept: true })
    client.rpc.mockResolvedValueOnce(answer('declined'))
    expect(await api.answerKinRequest(BRUNO, false)).toEqual({ ok: true, value: 'declined' })
    client.rpc.mockResolvedValueOnce(answer('not_pending'))
    expect(await api.answerKinRequest(BRUNO, true)).toEqual({ ok: true, value: 'notPending' })
    client.rpc.mockResolvedValueOnce(answer('something new'))
    expect(await api.answerKinRequest(BRUNO, true)).toEqual({ ok: false, error: 'unknown' })
  })

  it('splits my requests into incoming and sent', async () => {
    const row = (direction: string, id: string) => ({
      direction,
      rider_id: id,
      handle: id,
      display_name: null,
      avatar_path: null,
      bike_model: null,
      sent_at: '2026-12-06T10:00:00Z',
      expires_at: '2027-01-05T10:00:00Z',
    })
    client.rpc.mockResolvedValueOnce(
      answer([row('incoming', 'aija'), row('outgoing', 'centis'), row('incoming', 'elza')]),
    )
    const result = await api.myKinRequests()
    expect(result.ok && result.value.incoming.map((request) => request.id)).toEqual([
      'aija',
      'elza',
    ])
    expect(result.ok && result.value.outgoing).toEqual([
      {
        id: 'centis',
        handle: 'centis',
        displayName: null,
        avatarPath: null,
        bikeModel: null,
        sentAt: '2026-12-06T10:00:00Z',
        expiresAt: '2027-01-05T10:00:00Z',
      },
    ])
  })

  it('withdraws, blocks and unblocks', async () => {
    client.rpc.mockResolvedValue(answer(true))
    expect(await api.withdrawKinRequest(BRUNO)).toEqual({ ok: true, value: true })
    expect(client.rpc).toHaveBeenLastCalledWith('withdraw_kin_request', { rider: BRUNO })
    expect(await api.blockRider(BRUNO)).toEqual({ ok: true, value: true })
    expect(client.rpc).toHaveBeenLastCalledWith('block_rider', { rider: BRUNO })
    expect(await api.unblockRider(BRUNO)).toEqual({ ok: true, value: true })
    expect(client.rpc).toHaveBeenLastCalledWith('unblock_rider', { rider: BRUNO })
    client.rpc.mockResolvedValue(answer(false))
    expect(await api.blockRider(BRUNO)).toEqual({ ok: true, value: false })
  })

  it('finds the rider behind a personal link, with the token only in the body', async () => {
    client.rpc.mockResolvedValueOnce(answer([cardRow('none', true)]))
    const found = await api.riderByLink('K7QM4XPAH4RV9NQT')
    expect(found.ok && found.value?.id).toBe(BRUNO)
    expect(client.rpc).toHaveBeenCalledWith('rider_by_link', { link_token: 'K7QM4XPAH4RV9NQT' })
    // Reset, unknown, Nobody or a block: no row, all the same.
    client.rpc.mockResolvedValueOnce(answer([]))
    expect(await api.riderByLink('K7QM4XPAH4RV9NQT')).toEqual({ ok: true, value: null })
    client.rpc.mockResolvedValueOnce(refused('sign in first'))
    expect(await api.riderByLink('K7QM4XPAH4RV9NQT')).toEqual({ ok: false, error: 'unknown' })
  })

  it("reads and resets the rider's own link", async () => {
    client.rpc.mockResolvedValueOnce(answer('K7QM4XPAH4RV9NQT'))
    expect(await api.myRiderLink()).toEqual({ ok: true, value: 'K7QM4XPAH4RV9NQT' })
    expect(client.rpc).toHaveBeenLastCalledWith('my_rider_link')
    client.rpc.mockResolvedValueOnce(answer('ZZZZ4XPAH4RV9NQT'))
    expect(await api.resetRiderLink()).toEqual({ ok: true, value: 'ZZZZ4XPAH4RV9NQT' })
    expect(client.rpc).toHaveBeenLastCalledWith('reset_rider_link')
    client.rpc.mockResolvedValueOnce(answer(null))
    expect(await api.myRiderLink()).toEqual({ ok: false, error: 'unknown' })
    client.rpc.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await api.resetRiderLink()).toEqual({ ok: false, error: 'network' })
  })

  it('lists the riders I blocked', async () => {
    client.rpc.mockResolvedValueOnce(
      answer([
        {
          rider_id: BRUNO,
          handle: 'bruno.k',
          display_name: 'Bruno',
          avatar_path: null,
          blocked_at: '2026-12-06T10:00:00Z',
        },
      ]),
    )
    expect(await api.myBlockedRiders()).toEqual({
      ok: true,
      value: [
        {
          id: BRUNO,
          handle: 'bruno.k',
          displayName: 'Bruno',
          avatarPath: null,
          blockedAt: '2026-12-06T10:00:00Z',
        },
      ],
    })
    client.rpc.mockResolvedValueOnce(refused('sign in first'))
    expect(await api.myBlockedRiders()).toEqual({ ok: false, error: 'unknown' })
  })
})
