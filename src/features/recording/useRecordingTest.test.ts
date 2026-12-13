import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useUpdatePromptHeld } from '../../pwa/updateHold'
import { saveSession, type TestSession } from './session'
import { useRecordingTest } from './useRecordingTest'

const useBoth = () => ({ test: useRecordingTest(), held: useUpdatePromptHeld() })

describe('the recording test page and the "new version" card', () => {
  it('holds the card back while a run is open, and lets it go once stopped', () => {
    const { result } = renderHook(useBoth)
    expect(result.current.held).toBe(false)

    act(() => result.current.test.start())
    expect(result.current.test.session?.stoppedAt).toBeNull()
    expect(result.current.held).toBe(true)

    act(() => result.current.test.stop())
    expect(result.current.held).toBe(false)
  })

  it('holds it for a run left open by a reload too, until it is cleared', () => {
    const open: TestSession = {
      version: 1,
      startedAt: Date.now() - 60_000,
      stoppedAt: null,
      app: '0.5.5',
      device: 'Android · installed app',
      fixes: [],
      events: [{ t: Date.now() - 60_000, kind: 'started' }],
      signals: [],
    }
    saveSession(open)
    const { result } = renderHook(useBoth)
    expect(result.current.held).toBe(true)

    act(() => result.current.test.clear())
    expect(result.current.held).toBe(false)
  })
})
