import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LiveTopic } from '../../lib/api/riderLive'
import {
  createLiveSchedule,
  FOCUS_QUIET_MS,
  REJOIN_WAIT_MS,
  RETURN_DELAY_MS,
  SIGNAL_DELAY_MS,
} from './liveSchedule'

/** What is read on the way back. */
const EVERYTHING: LiveTopic[] = ['chat', 'inbox', 'kin', 'ride', 'riding', 'sos']

const state = { visibility: 'visible' as DocumentVisibilityState, online: true }
let reads: LiveTopic[][]
let schedule: ReturnType<typeof createLiveSchedule>

beforeEach(() => {
  vi.useFakeTimers()
  state.visibility = 'visible'
  state.online = true
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => state.visibility)
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => state.online)
  reads = []
  schedule = createLiveSchedule((due) => reads.push([...due].sort()))
  schedule.joined()
})

afterEach(() => {
  schedule.stop()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const lock = () => {
  state.visibility = 'hidden'
  schedule.away()
}
const unlock = () => {
  state.visibility = 'visible'
  schedule.back()
}
const pass = (ms: number) => vi.advanceTimersByTime(ms)

describe('signals', () => {
  it('reads nothing on the first join: the screens have just read', () => {
    pass(60_000)
    expect(reads).toEqual([])
  })

  it('reads a burst of signals once, and only what changed', () => {
    schedule.signal('ride')
    pass(100)
    schedule.signal('ride')
    pass(SIGNAL_DELAY_MS)
    expect(reads).toEqual([['ride']])

    schedule.signal('kin')
    schedule.signal('ride')
    pass(SIGNAL_DELAY_MS)
    expect(reads).toEqual([['ride'], ['kin', 'ride']])
  })

  it('keeps a signal heard behind another app for the way back', () => {
    lock()
    schedule.signal('ride')
    pass(60_000)
    expect(reads).toEqual([])
    unlock()
    pass(RETURN_DELAY_MS)
    expect(reads).toEqual([EVERYTHING])
  })
})

describe('coming back', () => {
  it('to the front: reads everything once, although no signal came', () => {
    lock()
    pass(600_000)
    unlock()
    pass(RETURN_DELAY_MS)
    expect(reads).toEqual([EVERYTHING])
    pass(60_000)
    expect(reads).toHaveLength(1)
  })

  it('to the front, the network and the channel within a moment: one read, after the last', () => {
    lock()
    state.online = false
    schedule.lost()
    pass(600_000)
    unlock()
    pass(200)
    state.online = true
    schedule.back()
    pass(400)
    expect(reads).toEqual([])
    schedule.joined()
    pass(SIGNAL_DELAY_MS)
    expect(reads).toEqual([EVERYTHING])
    pass(60_000)
    expect(reads).toHaveLength(1)
  })

  it('with a channel that turns out to be lost: waits for it, so still one read', () => {
    lock()
    unlock()
    pass(300)
    schedule.lost()
    pass(1500)
    expect(reads).toEqual([])
    schedule.joined()
    pass(SIGNAL_DELAY_MS)
    expect(reads).toEqual([EVERYTHING])
    pass(60_000)
    expect(reads).toHaveLength(1)
  })

  it('waits 3 seconds at most, whatever happens, and reads again once the channel is back', () => {
    lock()
    schedule.lost()
    unlock()
    pass(1000)
    schedule.back()
    pass(1000)
    schedule.lost()
    pass(REJOIN_WAIT_MS - 2000 - 1)
    expect(reads).toEqual([])
    pass(1)
    expect(reads).toHaveLength(1)
    // A change between that read and the channel would be missed otherwise.
    pass(5000)
    schedule.joined()
    pass(SIGNAL_DELAY_MS)
    expect(reads).toHaveLength(2)
  })

  it('reads nothing offline, or when the phone is locked again at once', () => {
    lock()
    state.online = false
    unlock()
    pass(60_000)
    expect(reads).toEqual([])

    state.online = true
    schedule.back()
    pass(200)
    lock()
    pass(60_000)
    expect(reads).toEqual([])
    unlock()
    pass(RETURN_DELAY_MS)
    expect(reads).toHaveLength(1)
  })

  it('to the channel alone, in front all the while: reads everything', () => {
    schedule.lost()
    pass(20_000)
    schedule.joined()
    pass(SIGNAL_DELAY_MS)
    expect(reads).toEqual([EVERYTHING])
  })
})

// A locked or sleeping computer doesn't always tell the page that it was hidden.
describe('the window in use again', () => {
  it('reads everything once, when the last read is old enough', () => {
    pass(FOCUS_QUIET_MS)
    schedule.focused()
    pass(RETURN_DELAY_MS)
    expect(reads).toEqual([EVERYTHING])

    // To and fro between two windows.
    schedule.focused()
    pass(FOCUS_QUIET_MS - RETURN_DELAY_MS)
    schedule.focused()
    pass(RETURN_DELAY_MS - 1)
    expect(reads).toHaveLength(1)
    pass(1)
    schedule.focused()
    pass(RETURN_DELAY_MS)
    expect(reads).toHaveLength(2)
  })

  it('together with coming to the front: still one read', () => {
    lock()
    pass(600_000)
    unlock()
    pass(50)
    schedule.focused()
    pass(60_000)
    expect(reads).toEqual([EVERYTHING])
  })
})

it('stops for good', () => {
  schedule.signal('ride')
  schedule.stop()
  pass(60_000)
  expect(reads).toEqual([])
})
