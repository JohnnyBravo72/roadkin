import { describe, expect, it, vi } from 'vitest'
import { createHandler, type AdminClient } from './handler.ts'

const file = (i: number) => `00000000-0000-4000-8000-0000000000a1/slot-${i}.webp`
const files = (count: number, from = 0) => Array.from({ length: count }, (_, i) => file(from + i))

interface Fakes {
  /** What chat_photo_files_to_delete answers, call by call; after the last, nothing. */
  rounds?: string[][]
  inUse?: number | null
  databaseFails?: boolean
  /** Storage deletes: 'ok' deletes them all, 'none' deletes nothing, 'error' fails. */
  storage?: 'ok' | 'none' | 'error'
}

function setUp({ rounds = [], inUse = 0, databaseFails = false, storage = 'ok' }: Fakes = {}) {
  const left = [...rounds]
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    if (databaseFails) return { data: null, error: { message: 'no' } }
    if (fn === 'chat_photo_files_to_delete') {
      const names = left.shift() ?? []
      return { data: names.slice(0, args.batch as number).map((name) => ({ name })), error: null }
    }
    if (inUse === null) return { data: null, error: { message: 'no' } }
    return { data: Math.min(inUse, (args.names as string[]).length), error: null }
  })
  const remove = vi.fn(async (names: string[]) => {
    if (storage === 'error') return { data: null, error: { message: 'no' } }
    return { data: storage === 'ok' ? names.map((name) => ({ name })) : [], error: null }
  })
  const from = vi.fn<(bucket: string) => { remove: typeof remove }>(() => ({ remove }))
  const log = vi.fn()
  const handler = createHandler({
    admin: { rpc, storage: { from } } as unknown as AdminClient,
    secret: 'shared',
    log,
  })
  const post = (body: unknown = {}, secret: string | null = 'shared') =>
    handler(
      new Request('https://functions.test/chat-photo-cleanup', {
        method: 'POST',
        headers: secret === null ? {} : { 'x-cleanup-secret': secret },
        body: JSON.stringify(body),
      }),
    )
  return { rpc, remove, from, log, handler, post }
}

describe('chat-photo-cleanup', () => {
  it('refuses a call without the secret, or with another, before asking anything', async () => {
    const { rpc, remove, post } = setUp({ rounds: [files(3)] })
    for (const secret of [null, '', 'guess', 'Shared', 'shared2']) {
      const response = await post({}, secret)
      expect(response.status).toBe(401)
      expect(await response.json()).toEqual({ error: 'unauthorized' })
    }
    expect(rpc).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
  })

  it('answers only POST', async () => {
    const { rpc, handler } = setUp()
    const response = await handler(
      new Request('https://functions.test/chat-photo-cleanup', {
        headers: { 'x-cleanup-secret': 'shared' },
      }),
    )
    expect(response.status).toBe(405)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('deletes what the database names, a hundred at a time, from the chat photos only', async () => {
    const { rpc, remove, from, post } = setUp({ rounds: [files(250)] })
    const response = await post()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ deleted: 250, failed: 0 })
    expect(rpc).toHaveBeenCalledWith('chat_photo_files_to_delete', { batch: 500 })
    expect(rpc).toHaveBeenCalledWith('chat_photo_files_in_use', { names: files(250) })
    expect(remove.mock.calls.map(([names]) => names.length)).toEqual([100, 100, 50])
    expect(remove.mock.calls.flatMap(([names]) => names)).toEqual(files(250))
    expect(from.mock.calls.every(([bucket]) => bucket === 'chat-photos')).toBe(true)
  })

  it('goes on while there are more, and stops when the database names none', async () => {
    const { remove, post } = setUp({ rounds: [files(500), files(500, 500), files(20, 1000)] })
    expect(await (await post()).json()).toEqual({ deleted: 1020, failed: 0 })
    expect(remove).toHaveBeenCalledTimes(11)
  })

  it('never takes a file from the request', async () => {
    const { remove, post } = setUp({ rounds: [files(1)] })
    await post({ names: ['someone/else.webp'], path: 'x', bucket: 'avatars', dry_run: 'yes' })
    expect(remove.mock.calls.flatMap(([names]) => names)).toEqual([file(0)])
  })

  it('deletes nothing when the second look finds a file in use', async () => {
    const { remove, post } = setUp({ rounds: [files(5)], inUse: 1 })
    const response = await post()
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'in_use', deleted: 0, failed: 0 })
    expect(remove).not.toHaveBeenCalled()
  })

  it("deletes nothing when the database can't say", async () => {
    for (const fakes of [{ databaseFails: true }, { rounds: [files(5)], inUse: null }]) {
      const { remove, post } = setUp(fakes)
      const response = await post()
      expect(response.status).toBe(500)
      expect(((await response.json()) as { error: string }).error).toBe('database')
      expect(remove).not.toHaveBeenCalled()
    }
  })

  it('counts a failed delete and leaves the rest for the next call', async () => {
    const { remove, post } = setUp({ rounds: [files(500), files(500, 500)], storage: 'error' })
    const response = await post()
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ deleted: 0, failed: 500 })
    expect(remove).toHaveBeenCalledTimes(5)
  })

  it("never goes round on files Storage didn't delete", async () => {
    const { rpc, post } = setUp({ rounds: [files(500), files(500)], storage: 'none' })
    expect(await (await post()).json()).toEqual({ deleted: 0, failed: 0 })
    expect(rpc.mock.calls.filter(([fn]) => fn === 'chat_photo_files_to_delete')).toHaveLength(1)
  })

  it('in a dry run deletes nothing and says how many would go', async () => {
    const { rpc, remove, post } = setUp({ rounds: [files(7)], inUse: 0 })
    const response = await post({ dry_run: true })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ dry_run: true, would_delete: 7, in_use: 0 })
    expect(rpc).toHaveBeenCalledWith('chat_photo_files_to_delete', { batch: 1000 })
    expect(remove).not.toHaveBeenCalled()
  })

  it('in a dry run says how many the second look finds in use', async () => {
    const { remove, post } = setUp({ rounds: [files(7)], inUse: 2 })
    expect(await (await post({ dry_run: true })).json()).toEqual({
      dry_run: true,
      would_delete: 5,
      in_use: 2,
    })
    expect(remove).not.toHaveBeenCalled()
  })

  it('logs counts, never a file name', async () => {
    for (const fakes of [
      { rounds: [files(3)] },
      { rounds: [files(3)], inUse: 1 },
      { rounds: [files(3)], storage: 'error' as const },
    ]) {
      const { log, post } = setUp(fakes)
      await post()
      await post({ dry_run: true })
      const logged = log.mock.calls.map(([message]) => message as string).join('\n')
      expect(logged).toMatch(/chat-photo-cleanup: /)
      expect(logged).not.toMatch(/slot-|0000000000a1|\.webp/)
    }
  })
})
