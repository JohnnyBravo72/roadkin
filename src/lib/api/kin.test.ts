import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake Supabase client: the test sets what each function answers.
const client = { rpc: vi.fn() }
vi.mock('../supabase', () => ({ supabase: () => client }))

const api = await import('./kin')

const INVITER = '00000000-0000-4000-8000-0000000001a1'
const answer = (data: unknown) => ({ data, error: null })
const refused = (message: string) => ({ data: null, error: { message, code: 'P0001' } })

beforeEach(() => {
  client.rpc.mockReset()
})

describe('Kin API', () => {
  it('makes an invite and returns the code once', async () => {
    client.rpc.mockResolvedValue(answer([{ code: 'K7QM4XPA', expires_at: '2026-12-11T18:00:00Z' }]))
    expect(await api.createKinInvite()).toEqual({
      ok: true,
      value: { code: 'K7QM4XPA', expiresAt: '2026-12-11T18:00:00Z' },
    })
    expect(client.rpc).toHaveBeenCalledWith('create_kin_invite')
  })

  it("turns the database's answers about a code into the app's words", async () => {
    const cases = [
      ['ok', 'ok'],
      ['already_kin', 'alreadyKin'],
      ['own', 'own'],
      ['invalid', 'invalid'],
      ['too_many_tries', 'tooManyTries'],
    ] as const
    for (const [database, app] of cases) {
      const withRider = database === 'ok' || database === 'already_kin'
      client.rpc.mockResolvedValueOnce(
        answer([
          {
            result: database,
            rider_id: withRider ? INVITER : null,
            display_name: withRider ? 'Andris' : null,
            bike_model: null,
          },
        ]),
      )
      expect(await api.peekKinInvite('K7QM4XPA')).toEqual({
        ok: true,
        value: {
          result: app,
          inviter: withRider ? { id: INVITER, displayName: 'Andris', bikeModel: null } : null,
        },
      })
    }
    expect(client.rpc).toHaveBeenCalledWith('peek_kin_invite', { code: 'K7QM4XPA' })
  })

  it('accepts a code', async () => {
    client.rpc.mockResolvedValue(
      answer([
        { result: 'ok', rider_id: INVITER, display_name: 'Andris', bike_model: 'Africa Twin' },
      ]),
    )
    expect(await api.acceptKinInvite('K7QM4XPA')).toEqual({
      ok: true,
      value: {
        result: 'ok',
        inviter: { id: INVITER, displayName: 'Andris', bikeModel: 'Africa Twin' },
      },
    })
    expect(client.rpc).toHaveBeenCalledWith('accept_kin_invite', { code: 'K7QM4XPA' })
  })

  it('opens a code: a request to the inviter, or friends at once if they had asked', async () => {
    const row = (result: string) => ({
      result,
      rider_id: INVITER,
      display_name: 'Andris',
      bike_model: null,
    })
    const inviter = { id: INVITER, displayName: 'Andris', bikeModel: null }
    client.rpc.mockResolvedValueOnce(answer([row('ok')]))
    expect(await api.openKinInvite('K7QM4XPA')).toEqual({
      ok: true,
      value: { result: 'ok', inviter },
    })
    expect(client.rpc).toHaveBeenCalledWith('open_kin_invite', { code: 'K7QM4XPA' })
    client.rpc.mockResolvedValueOnce(answer([row('kin')]))
    expect(await api.openKinInvite('K7QM4XPA')).toEqual({
      ok: true,
      value: { result: 'kin', inviter },
    })
    client.rpc.mockResolvedValueOnce(answer([{ ...row('invalid'), rider_id: null }]))
    expect(await api.openKinInvite('K7QM4XPA')).toEqual({
      ok: true,
      value: { result: 'invalid', inviter: null },
    })
  })

  it('treats an answer it does not know as an error', async () => {
    client.rpc.mockResolvedValue(answer([{ result: 'something new', rider_id: null }]))
    expect(await api.acceptKinInvite('K7QM4XPA')).toEqual({ ok: false, error: 'unknown' })
    client.rpc.mockResolvedValue(answer([]))
    expect(await api.peekKinInvite('K7QM4XPA')).toEqual({ ok: false, error: 'unknown' })
  })

  it('lists my Kin', async () => {
    client.rpc.mockResolvedValue(
      answer([
        {
          rider_id: INVITER,
          display_name: 'Andris',
          avatar_path: `${INVITER}/avatar-1.webp`,
          bike_model: null,
          kin_since: '2026-12-04T18:00:00Z',
        },
      ]),
    )
    expect(await api.listMyKin()).toEqual({
      ok: true,
      value: [
        {
          id: INVITER,
          displayName: 'Andris',
          avatarPath: `${INVITER}/avatar-1.webp`,
          bikeModel: null,
          kinSince: '2026-12-04T18:00:00Z',
        },
      ],
    })
  })

  it('removes a Kin', async () => {
    client.rpc.mockResolvedValue(answer(true))
    expect(await api.removeKin(INVITER)).toEqual({ ok: true, value: true })
    expect(client.rpc).toHaveBeenCalledWith('remove_kin', { rider: INVITER })
  })

  it('tells a lost connection from other failures', async () => {
    client.rpc.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await api.listMyKin()).toEqual({ ok: false, error: 'network' })
    client.rpc.mockResolvedValueOnce(refused('sign in first'))
    expect(await api.createKinInvite()).toEqual({ ok: false, error: 'unknown' })
  })
})
