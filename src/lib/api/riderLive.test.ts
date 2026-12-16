import { beforeEach, describe, expect, it, vi } from 'vitest'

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
}
vi.mock('../supabase', () => ({ supabase: () => client }))

const { watchRider } = await vi.importActual<typeof import('./riderLive')>('./riderLive')

const broadcast = (event: string) =>
  fake.listeners.filter((l) => l.event === event).forEach((l) => l.callback())
const handlers = () => ({ onSignal: vi.fn(), onJoined: vi.fn(), onLost: vi.fn() })

beforeEach(() => {
  fake.listeners = []
  fake.status = undefined
  vi.clearAllMocks()
})

describe("a rider's live channel", () => {
  it("is the rider's own private topic, listening only for the two broadcasts", () => {
    watchRider('u1', handlers())
    expect(fake.topic).toBe('rider:u1')
    expect(fake.options).toEqual({ config: { private: true } })
    expect(fake.listeners.map(({ type, event }) => ({ type, event }))).toEqual([
      { type: 'broadcast', event: 'kin' },
      { type: 'broadcast', event: 'ride' },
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
