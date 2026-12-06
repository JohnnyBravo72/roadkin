import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UPDATE_CHECK_EVERY_MS, UPDATE_CHECK_GAP_MS, watchForUpdates } from './watchForUpdates'

function fakeRegistration() {
  return { update: vi.fn(async () => undefined), installing: null as ServiceWorker | null }
}

let visibility: DocumentVisibilityState = 'visible'
let online = true
let stop: () => void = () => {}

function comeToFront() {
  visibility = 'visible'
  document.dispatchEvent(new Event('visibilitychange'))
}

function goToBackground() {
  visibility = 'hidden'
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers()
  visibility = 'visible'
  online = true
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
})

afterEach(() => {
  stop()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('looking for a new version', () => {
  it('checks when the app comes back to the front, not when it goes to the background', () => {
    const registration = fakeRegistration()
    stop = watchForUpdates(registration)
    expect(registration.update).not.toHaveBeenCalled()

    goToBackground()
    expect(registration.update).not.toHaveBeenCalled()
    comeToFront()
    expect(registration.update).toHaveBeenCalledTimes(1)
  })

  it('asks at most once a minute when the rider switches apps back and forth', () => {
    const registration = fakeRegistration()
    stop = watchForUpdates(registration)
    comeToFront()
    goToBackground()
    comeToFront()
    expect(registration.update).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(UPDATE_CHECK_GAP_MS)
    comeToFront()
    expect(registration.update).toHaveBeenCalledTimes(2)
  })

  it('checks every hour while the app stays open', () => {
    const registration = fakeRegistration()
    stop = watchForUpdates(registration)
    vi.advanceTimersByTime(UPDATE_CHECK_EVERY_MS)
    expect(registration.update).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(UPDATE_CHECK_EVERY_MS)
    expect(registration.update).toHaveBeenCalledTimes(2)
  })

  it('skips the check offline and makes it once the connection is back', () => {
    const registration = fakeRegistration()
    stop = watchForUpdates(registration)
    online = false
    comeToFront()
    vi.advanceTimersByTime(UPDATE_CHECK_EVERY_MS)
    expect(registration.update).not.toHaveBeenCalled()

    online = true
    window.dispatchEvent(new Event('online'))
    expect(registration.update).toHaveBeenCalledTimes(1)
  })

  it('leaves a version that is still downloading alone', () => {
    const registration = fakeRegistration()
    registration.installing = {} as ServiceWorker
    stop = watchForUpdates(registration)
    comeToFront()
    expect(registration.update).not.toHaveBeenCalled()
  })

  it('a failed check is quiet and the next occasion tries again', async () => {
    const registration = fakeRegistration()
    registration.update.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    stop = watchForUpdates(registration)
    comeToFront()
    // Let the refusal settle: an unhandled one would fail the test run.
    await Promise.resolve()
    vi.advanceTimersByTime(UPDATE_CHECK_GAP_MS)
    comeToFront()
    expect(registration.update).toHaveBeenCalledTimes(2)
  })

  it('watches a registration once, and stops when asked', () => {
    const registration = fakeRegistration()
    stop = watchForUpdates(registration)
    const again = watchForUpdates(registration)
    comeToFront()
    expect(registration.update).toHaveBeenCalledTimes(1)
    again()

    stop()
    vi.advanceTimersByTime(UPDATE_CHECK_EVERY_MS)
    comeToFront()
    expect(registration.update).toHaveBeenCalledTimes(1)
  })
})
