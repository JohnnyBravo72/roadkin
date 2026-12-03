import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake Supabase client: the Edge Function call and signing out.
const invoke = vi.fn()
const signOut = vi.fn()
vi.mock('../supabase', () => ({
  supabase: () => ({ functions: { invoke }, auth: { signOut } }),
}))
const forgetAllAvatars = vi.hoisted(() => vi.fn())
vi.mock('./profile', () => ({ forgetAllAvatars }))

const api = await import('./account')

const answer = (status: number) =>
  new FunctionsHttpError(new Response(JSON.stringify({ error: 'x' }), { status }))

beforeEach(() => {
  invoke.mockReset().mockResolvedValue({ data: { deleted: true }, error: null })
  signOut.mockReset().mockResolvedValue({ error: null })
  forgetAllAvatars.mockReset()
})

describe('deleteMyAccount', () => {
  it('asks the delete-account function with the confirmation, then forgets this device', async () => {
    expect(await api.deleteMyAccount()).toEqual({ ok: true })
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke).toHaveBeenCalledWith('delete-account', {
      body: { confirm: 'delete my account' },
    })
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(forgetAllAvatars).toHaveBeenCalled()
  })

  it('sends only the confirmation: the server takes the rider from the session', async () => {
    await api.deleteMyAccount()
    const [, options] = invoke.mock.calls[0] as [string, { body: object }]
    expect(Object.keys(options)).toEqual(['body'])
    expect(options.body).toEqual({ confirm: api.DELETE_CONFIRMATION })
  })

  it('a session the server no longer accepts: signed out here, and said so', async () => {
    invoke.mockResolvedValue({ data: null, error: answer(401) })
    expect(await api.deleteMyAccount()).toEqual({ ok: false, error: 'sessionEnded' })
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(forgetAllAvatars).toHaveBeenCalled()
  })

  it.each([400, 403, 500, 503])(
    'the function answers %i: not deleted, still signed in',
    async (status) => {
      invoke.mockResolvedValue({ data: null, error: answer(status) })
      expect(await api.deleteMyAccount()).toEqual({ ok: false, error: 'unknown' })
      expect(signOut).not.toHaveBeenCalled()
      expect(forgetAllAvatars).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['the request did not go out', new FunctionsFetchError(new TypeError('Failed to fetch'))],
    ['Supabase could not reach the function', new FunctionsRelayError({})],
  ])('%s: no connection, still signed in', async (_case, error) => {
    invoke.mockResolvedValue({ data: null, error })
    expect(await api.deleteMyAccount()).toEqual({ ok: false, error: 'network' })
    expect(signOut).not.toHaveBeenCalled()
  })

  it('a failed fetch that throws: no connection', async () => {
    invoke.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await api.deleteMyAccount()).toEqual({ ok: false, error: 'network' })
    expect(signOut).not.toHaveBeenCalled()
  })

  it('anything else: not deleted', async () => {
    invoke.mockRejectedValue(new Error('surprise'))
    expect(await api.deleteMyAccount()).toEqual({ ok: false, error: 'unknown' })
    expect(signOut).not.toHaveBeenCalled()
  })
})
