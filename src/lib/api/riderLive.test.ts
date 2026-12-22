import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The other tests use a stand-in (src/test/riderLiveFake.ts); this one tests the real module
// against a fake Supabase client whose channel the test drives.
type Status = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED'
const fake = vi.hoisted(() => ({
  topic: '',
  options: undefined as unknown,
  listeners: [] as { type: string; event: string; callback: () => void }[],
  status: undefined as ((status: Status) => void) | undefined,
}))
const channel = {
  on: vi.fn((type: string, filter: { event: string }, callback: () => void) => {
    fake.listeners.push({ type, event: filter.event, callback })
    return channel
  }),
  subscribe: vi.fn((callback: (status: Status) => void) => {
    fake.status = callback
    return channel
  }),
}
const client = {
  channel: vi.fn((topic: string, options: unknown) => {
    fake.topic = topic
    fake.options = options
    return channel
  }),
  removeChannel: vi.fn(async () => 'ok'),
  realtime: { setAuth: vi.fn(async () => {}) },
}
vi.mock('../supabase', () => ({ supabase: () => client }))

const { REOPEN_DELAYS_MS, STEADY_MS, watchRider } =
  await vi.importActual<typeof import('./riderLive')>('./riderLive')

const broadcast = (event: string) =>
  fake.listeners.filter((l) => l.event === event).forEach((l) => l.callback())
const handlers = () => ({ onSignal: vi.fn(), onJoined: vi.fn(), onLost: vi.fn() })

beforeEach(() => {
  fake.listeners = []
  fake.status = undefined
  vi.clearAllMocks()
})

describe("a rider's live channel", () => {
  it("is the rider's own private topic, listening only for the four broadcasts", () => {
    watchRider('u1', handlers())
    expect(fake.topic).toBe('rider:u1')
    expect(fake.options).toEqual({ config: { private: true } })
    expect(fake.listeners.map(({ type, event }) => ({ type, event }))).toEqual([
      { type: 'broadcast', event: 'kin' },
      { type: 'broadcast', event: 'ride' },
      { type: 'broadcast', event: 'inbox' },
      { type: 'broadcast', event: 'riding' },
      { type: 'broadcast', event: 'chat' },
      { type: 'broadcast', event: 'sos' },
    ])
  })

  it('tells which lists changed, and when the channel is joined, lost and joined again', () => {
    const live = handlers()
    watchRider('u1', live)
    fake.status?.('SUBSCRIBED')
    expect(live.onJoined).toHaveBeenCalledTimes(1)

    broadcast('ride')
    broadcast('kin')
    expect(live.onSignal.mock.calls).toEqual([['ride'], ['kin']])

    fake.status?.('CHANNEL_ERROR')
    expect(live.onLost).toHaveBeenCalledTimes(1)
    fake.status?.('SUBSCRIBED')
    expect(live.onJoined).toHaveBeenCalledTimes(2)
  })

  it('leaves the channel when stopped, and says nothing more', () => {
    const live = handlers()
    const stop = watchRider('u1', live)
    stop()
    expect(client.removeChannel).toHaveBeenCalledWith(channel)
    fake.status?.('CLOSED')
    expect(live.onLost).not.toHaveBeenCalled()
  })
})

// When a sign-in token runs out on a sleeping phone or computer, the server closes the channel;
// the library then forgets it and never joins it again, though its connection comes back.
describe('a channel the server closed', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
  const opened = () => client.channel.mock.calls.length

  it('is opened again with a fresh token, and is heard again', async () => {
    const live = handlers()
    watchRider('u1', live)
    fake.status?.('SUBSCRIBED')
    fake.listeners = []
    fake.status?.('CLOSED')
    expect(live.onLost).toHaveBeenCalledTimes(1)
    expect(opened()).toBe(1)

    // Not before the token is there, however long that takes.
    let tokenIsHere = () => {}
    client.realtime.setAuth.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        tokenIsHere = resolve
      }),
    )
    await pass(REOPEN_DELAYS_MS[0] + 5000)
    expect(client.realtime.setAuth).toHaveBeenCalledTimes(1)
    expect(opened()).toBe(1)
    tokenIsHere()
    await pass(0)
    expect(opened()).toBe(2)
    expect(fake.topic).toBe('rider:u1')
    expect(fake.options).toEqual({ config: { private: true } })

    fake.status?.('SUBSCRIBED')
    expect(live.onJoined).toHaveBeenCalledTimes(2)
    broadcast('ride')
    expect(live.onSignal.mock.calls).toEqual([['ride']])
  })

  it('is left to the library when only the connection was lost', async () => {
    watchRider('u1', handlers())
    fake.status?.('SUBSCRIBED')
    fake.status?.('CHANNEL_ERROR')
    fake.status?.('TIMED_OUT')
    await pass(120_000)
    expect(opened()).toBe(1)
  })

  it('is opened again without a token too: the library tries until it is let in', async () => {
    watchRider('u1', handlers())
    fake.status?.('CLOSED')
    client.realtime.setAuth.mockRejectedValueOnce(new Error('offline'))
    await pass(REOPEN_DELAYS_MS[0])
    expect(opened()).toBe(2)
  })

  it('waits longer each time it is closed at once, and starts over after a steady minute', async () => {
    watchRider('u1', handlers())
    let count = 1
    for (const delay of [...REOPEN_DELAYS_MS, REOPEN_DELAYS_MS.at(-1)!]) {
      fake.status?.('SUBSCRIBED')
      fake.status?.('CLOSED')
      await pass(delay - 1)
      expect(opened()).toBe(count)
      await pass(1)
      expect(opened()).toBe(++count)
    }
    fake.status?.('SUBSCRIBED')
    await pass(STEADY_MS)
    fake.status?.('CLOSED')
    await pass(REOPEN_DELAYS_MS[0])
    expect(opened()).toBe(count + 1)
  })

  it('stays closed once the rider signed out', async () => {
    const stop = watchRider('u1', handlers())
    fake.status?.('CLOSED')
    stop()
    await pass(120_000)
    expect(opened()).toBe(1)
    expect(client.removeChannel).not.toHaveBeenCalled()
  })
})
