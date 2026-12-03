import { afterEach, describe, expect, it, vi } from 'vitest'
import { hasSeenIntro, INTRO_SEEN_STORAGE_KEY, setIntroSeen } from './introSeen'

describe('intro seen on this device', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('is not seen on a first launch, and stays seen once marked', () => {
    expect(hasSeenIntro()).toBe(false)
    setIntroSeen()
    expect(hasSeenIntro()).toBe(true)
    expect(localStorage.getItem(INTRO_SEEN_STORAGE_KEY)).toBe('1')
  })

  it('without storage (private mode) counts as not seen and marking it does no harm', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => setIntroSeen()).not.toThrow()
    expect(hasSeenIntro()).toBe(false)
  })
})
