import { afterEach, describe, expect, it } from 'vitest'
import { dismissNudge, nudgeDismissed, SOS_NUDGE_KEY, SOS_NUDGE_WAIT_MS } from './nudgeMemory'

afterEach(() => localStorage.removeItem(SOS_NUDGE_KEY))

describe('the nudge to pick who gets the SOS', () => {
  it('shows until "Not now", then stays away for 30 days', () => {
    const now = Date.parse('2026-12-22T10:00:00Z')
    expect(nudgeDismissed(now)).toBe(false)
    dismissNudge(now)
    expect(nudgeDismissed(now + SOS_NUDGE_WAIT_MS - 1)).toBe(true)
    expect(nudgeDismissed(now + SOS_NUDGE_WAIT_MS)).toBe(false)
  })

  it('ignores what it cannot read', () => {
    localStorage.setItem(SOS_NUDGE_KEY, 'soon')
    expect(nudgeDismissed()).toBe(false)
  })
})
