import { beforeEach, describe, expect, it, vi } from 'vitest'

// The other tests use a stand-in (src/test/kinLiveFake.ts); this one tests the real module
// against a fake Supabase client whose channel the test drives.
type Status = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED'
const fake = vi.hoisted(() => ({
  topic: '',
  options: undefined as unknown,
  listeners: [] as { type: string; filter: unknown; callback: () => void }[],
  status: undefined as ((status: Status) => void) | undefined,
}))
const channel = {
  on: vi.fn((type: string, filter: unknown, callback: () => void) => {
    fake.listeners.push({ type, filter, callback })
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

const { watchKinChanges } = await vi.importActual<typeof import('./kinLive')>('./kinLive')

const broadcast = () => fake.listeners.forEach((listener) => listener.callback())

beforeEach(() => {
  fake.listeners = []
  fake.status = undefined
  vi.clearAllMocks()
})

describe('live Friends changes', () => {
  it("joins the rider's own private topic and listens only for the 'kin' broadcast", () => {
    watchKinChanges('u1', () => {})
    expect(fake.topic).toBe('rider:u1')
    expect(fake.options).toEqual({ config: { private: true } })
    expect(fake.listeners.map(({ type, filter }) => ({ type, filter }))).toEqual([
      { type: 'broadcast', filter: { event: 'kin' } },
    ])
  })

  it('tells on every broadcast, and again after a lost connection, not on the first join', () => {
    const onChange = vi.fn()
    watchKinChanges('u1', onChange)
    fake.status?.('SUBSCRIBED')
    expect(onChange).not.toHaveBeenCalled()

    broadcast()
    expect(onChange).toHaveBeenCalledTimes(1)

    fake.status?.('CHANNEL_ERROR')
    expect(onChange).toHaveBeenCalledTimes(1)
    fake.status?.('SUBSCRIBED')
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('leaves the channel when stopped', () => {
    const stop = watchKinChanges('u1', () => {})
    stop()
    expect(client.removeChannel).toHaveBeenCalledWith(channel)
  })
})
