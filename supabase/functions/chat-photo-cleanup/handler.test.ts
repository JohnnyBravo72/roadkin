import { describe, expect, it, vi } from 'vitest'
import { createHandler, type AdminClient } from './handler.ts'

const file = (i: number) => `00000000-0000-4000-8000-0000000000a1/slot-${i}.webp`
const files = (count: number, from = 0) => Array.from({ length: count }, (_, i) => file(from + i))
const checkinFile = (i: number) => `00000000-0000-4000-8000-0000000000b2/checkin-${i}.webp`
const checkinFiles = (count: number) => Array.from({ length: count }, (_, i) => checkinFile(i))

interface Fakes {
  /** What chat_photo_files_to_delete answers, call by call; after the last, nothing. */
  rounds?: string[][]
  /** The same for checkin_photo_files_to_delete. */
  checkinRounds?: string[][]
  inUse?: number | null
  /** What checkin_photo_files_in_use answers, when not the same as for chat photos. */
  checkinInUse?: number | null
  databaseFails?: boolean
  /** Storage deletes: 'ok' deletes them all, 'none' deletes nothing, 'error' fails. */
  storage?: 'ok' | 'none' | 'error'
}

function setUp({
  rounds = [],
  checkinRounds = [],
  inUse = 0,
  checkinInUse = inUse,
  databaseFails = false,
  storage = 'ok',
}: Fakes = {}) {
  const left = { chat: [...rounds], checkin: [...checkinRounds] }
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    if (databaseFails) return { data: null, error: { message: 'no' } }
    const set = fn.startsWith('checkin_') ? 'checkin' : 'chat'
    if (fn.endsWith('_to_delete')) {
      const names = left[set].shift() ?? []
      return { data: names.slice(0, args.batch as number).map((name) => ({ name })), error: null }
    }
    const kept = set === 'checkin' ? checkinInUse : inUse
    if (kept === null) return { data: null, error: { message: 'no' } }
    return { data: Math.min(kept, (args.names as string[]).length), error: null }
  })
  const removed: { bucket: string; names: string[] }[] = []
  const from = vi.fn((bucket: string) => ({
    remove: async (names: string[]) => {
      removed.push({ bucket, names })
      if (storage === 'error') return { data: null, error: { message: 'no' } }
      return { data: storage === 'ok' ? names.map((name) => ({ name })) : [], error: null }
    },
  }))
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
  const removedFrom = (bucket: string) =>
    removed.filter((call) => call.bucket === bucket).map((call) => call.names)
  return { rpc, removed, removedFrom, log, handler, post }
}

const none = { deleted: 0, failed: 0 }

describe('chat-photo-cleanup', () => {
  it('refuses a call without the secret, or with another, before asking anything', async () => {
    const { rpc, removed, post } = setUp({ rounds: [files(3)], checkinRounds: [checkinFiles(2)] })
    for (const secret of [null, '', 'guess', 'Shared', 'shared2']) {
      const response = await post({}, secret)
      expect(response.status).toBe(401)
      expect(await response.json()).toEqual({ error: 'unauthorized' })
    }
    expect(rpc).not.toHaveBeenCalled()
    expect(removed).toEqual([])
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
    const { rpc, removed, removedFrom, post } = setUp({ rounds: [files(250)] })
    const response = await post()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      deleted: 250,
      failed: 0,
      chat: { deleted: 250, failed: 0 },
      checkin: none,
    })
    expect(rpc).toHaveBeenCalledWith('chat_photo_files_to_delete', { batch: 500 })
    expect(rpc).toHaveBeenCalledWith('chat_photo_files_in_use', { names: files(250) })
    expect(removedFrom('chat-photos').map((names) => names.length)).toEqual([100, 100, 50])
    expect(removedFrom('chat-photos').flat()).toEqual(files(250))
    expect(removed.every((call) => call.bucket === 'chat-photos')).toBe(true)
  })

  it('deletes the check-in photos the database names from their own bucket, after its own second look', async () => {
    const { rpc, removedFrom, post } = setUp({
      rounds: [files(2)],
      checkinRounds: [checkinFiles(3)],
    })
    expect(await (await post()).json()).toEqual({
      deleted: 5,
      failed: 0,
      chat: { deleted: 2, failed: 0 },
      checkin: { deleted: 3, failed: 0 },
    })
    expect(rpc).toHaveBeenCalledWith('checkin_photo_files_to_delete', { batch: 500 })
    expect(rpc).toHaveBeenCalledWith('checkin_photo_files_in_use', { names: checkinFiles(3) })
    expect(removedFrom('checkin-photos').flat()).toEqual(checkinFiles(3))
    expect(removedFrom('chat-photos').flat()).toEqual(files(2))
  })

  it('goes on while there are more, and stops when the database names none', async () => {
    const { removed, post } = setUp({ rounds: [files(500), files(500, 500), files(20, 1000)] })
    expect(await (await post()).json()).toMatchObject({ deleted: 1020, failed: 0 })
    expect(removed).toHaveLength(11)
  })

  it('never takes a file or a bucket from the request', async () => {
    const { removed, post } = setUp({ rounds: [files(1)], checkinRounds: [checkinFiles(1)] })
    await post({ names: ['someone/else.webp'], path: 'x', bucket: 'avatars', dry_run: 'yes' })
    expect(removed).toEqual([
      { bucket: 'chat-photos', names: [file(0)] },
      { bucket: 'checkin-photos', names: [checkinFile(0)] },
    ])
  })

  it('deletes nothing when the second look finds a file in use', async () => {
    const { removed, post } = setUp({
      rounds: [files(5)],
      checkinRounds: [checkinFiles(5)],
      inUse: 1,
    })
    const response = await post()
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({
      error: 'in_use',
      deleted: 0,
      failed: 0,
      chat: { ...none, error: 'in_use' },
      checkin: { ...none, error: 'in_use' },
    })
    expect(removed).toEqual([])
  })

  it('a check-in photo still kept stops only the check-in photos, and says so', async () => {
    const { removedFrom, post } = setUp({
      rounds: [files(2)],
      checkinRounds: [checkinFiles(4)],
      checkinInUse: 1,
    })
    const response = await post()
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({
      error: 'in_use',
      deleted: 2,
      failed: 0,
      chat: { deleted: 2, failed: 0 },
      checkin: { ...none, error: 'in_use' },
    })
    expect(removedFrom('checkin-photos')).toEqual([])
  })

  it("deletes nothing when the database can't say", async () => {
    for (const fakes of [
      { databaseFails: true },
      { rounds: [files(5)], checkinRounds: [checkinFiles(5)], inUse: null },
    ]) {
      const { removed, post } = setUp(fakes)
      const response = await post()
      expect(response.status).toBe(500)
      expect(((await response.json()) as { error: string }).error).toBe('database')
      expect(removed).toEqual([])
    }
  })

  it('counts a failed delete and leaves the rest for the next call', async () => {
    const { removed, post } = setUp({ rounds: [files(500), files(500, 500)], storage: 'error' })
    const response = await post()
    expect(response.status).toBe(500)
    expect(await response.json()).toMatchObject({ deleted: 0, failed: 500 })
    expect(removed).toHaveLength(5)
  })

  it("never goes round on files Storage didn't delete", async () => {
    const { rpc, post } = setUp({ rounds: [files(500), files(500)], storage: 'none' })
    expect(await (await post()).json()).toMatchObject({ deleted: 0, failed: 0 })
    expect(rpc.mock.calls.filter(([fn]) => fn === 'chat_photo_files_to_delete')).toHaveLength(1)
  })

  it('in a dry run deletes nothing and says how many would go, in each bucket', async () => {
    const { rpc, removed, post } = setUp({ rounds: [files(7)], checkinRounds: [checkinFiles(2)] })
    const response = await post({ dry_run: true })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      dry_run: true,
      would_delete: 9,
      in_use: 0,
      chat: { would_delete: 7, in_use: 0 },
      checkin: { would_delete: 2, in_use: 0 },
    })
    expect(rpc).toHaveBeenCalledWith('chat_photo_files_to_delete', { batch: 1000 })
    expect(rpc).toHaveBeenCalledWith('checkin_photo_files_to_delete', { batch: 1000 })
    expect(removed).toEqual([])
  })

  it('in a dry run says how many the second look finds in use', async () => {
    const { removed, post } = setUp({
      rounds: [files(7)],
      checkinRounds: [checkinFiles(3)],
      inUse: 2,
      checkinInUse: 1,
    })
    expect(await (await post({ dry_run: true })).json()).toEqual({
      dry_run: true,
      would_delete: 7,
      in_use: 3,
      chat: { would_delete: 5, in_use: 2 },
      checkin: { would_delete: 2, in_use: 1 },
    })
    expect(removed).toEqual([])
  })

  it('logs counts, never a file name', async () => {
    for (const fakes of [
      { rounds: [files(3)], checkinRounds: [checkinFiles(2)] },
      { rounds: [files(3)], checkinRounds: [checkinFiles(2)], inUse: 1 },
      { rounds: [files(3)], checkinRounds: [checkinFiles(2)], storage: 'error' as const },
    ]) {
      const { log, post } = setUp(fakes)
      await post()
      await post({ dry_run: true })
      const logged = log.mock.calls.map(([message]) => message as string).join('\n')
      expect(logged).toMatch(/chat-photo-cleanup: chat photos/)
      expect(logged).toMatch(/chat-photo-cleanup: check-in photos/)
      expect(logged).not.toMatch(/slot-|checkin-\d|0000000000a1|0000000000b2|\.webp/)
    }
  })
})
