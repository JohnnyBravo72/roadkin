import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadSession, saveSession, type TestSession } from './session'
import { usePhoneRecordingTest } from './usePhoneRecordingTest'

/** The Android recorder, as its file and whether it runs. */
const phone = { file: '', running: false, refuse: null as string | null }

beforeEach(() => {
  localStorage.clear()
  Object.assign(phone, { file: '', running: false, refuse: null })
  const nativePromise = vi.fn(
    async (_plugin: string, method: string, options?: { from?: number; resume?: boolean }) => {
      if (method === 'start') {
        if (phone.refuse) throw Object.assign(new Error('no'), { code: phone.refuse })
        if (!options?.resume) phone.file = ''
        phone.running = true
        phone.file += `E,${Date.now()},started,test\n`
      } else if (method === 'stop') {
        phone.running = false
        phone.file += `E,${Date.now()},stopped\n`
      } else if (method === 'clear') {
        phone.running = false
        phone.file = ''
      } else {
        const from = options?.from ?? 0
        return { running: phone.running, text: phone.file.slice(from), next: phone.file.length }
      }
    },
  )
  Object.assign(window, { Capacitor: { isNativePlatform: () => true, nativePromise } })
})

afterEach(() => {
  delete (window as { Capacitor?: unknown }).Capacitor
})

const open: TestSession = {
  version: 1,
  native: true,
  startedAt: Date.now() - 600_000,
  stoppedAt: null,
  app: '0.9.41',
  device: 'Android',
  fixes: [],
  events: [],
  signals: [],
}
const reading = (ago: number) => `P,${Date.now() - ago},56.95,24.1,5\n`

describe('usePhoneRecordingTest', () => {
  it('starts, stops with everything the recorder wrote, and clears', async () => {
    const { result } = renderHook(usePhoneRecordingTest)
    act(() => result.current.start())
    await waitFor(() => expect(result.current.session?.stoppedAt).toBeNull())
    expect(result.current.recording).toBe(true)

    phone.file += reading(0)
    act(() => result.current.stop())
    await waitFor(() => expect(result.current.session?.stoppedAt).not.toBeNull())
    expect(result.current.session?.fixes).toHaveLength(1)
    expect(result.current.session?.events.at(-1)?.kind).toBe('recorderStopped')
    // The readings stay in the app's file, never in the page's storage.
    expect(loadSession()?.fixes).toEqual([])

    act(() => result.current.clear())
    await waitFor(() => expect(result.current.session).toBeNull())
    expect(phone.file).toBe('')
  })

  it('a page closed and opened again finds the recording still going, without Resume', async () => {
    saveSession(open)
    Object.assign(phone, { running: true, file: reading(300_000) + reading(1000) })
    const { result } = renderHook(usePhoneRecordingTest)
    await waitFor(() => expect(result.current.recording).toBe(true))
    expect(result.current.session?.fixes).toHaveLength(2)
  })

  it('a recorder the phone stopped shows as interrupted, and Resume keeps its readings', async () => {
    saveSession(open)
    phone.file = reading(300_000)
    const { result } = renderHook(usePhoneRecordingTest)
    await waitFor(() => expect(result.current.session?.fixes).toHaveLength(1))
    expect(result.current.recording).toBe(false)
    expect(result.current.session?.stoppedAt).toBeNull()

    act(() => result.current.resume())
    await waitFor(() => expect(result.current.recording).toBe(true))
    expect(phone.file).toContain('P,')
  })

  it('an hour without moving ended the run: it opens as stopped then', async () => {
    saveSession(open)
    const at = Date.now() - 60_000
    phone.file = `E,${at},stoodStill\nE,${at},stopped\n`
    const { result } = renderHook(usePhoneRecordingTest)
    await waitFor(() => expect(result.current.session?.stoppedAt).toBe(at))
  })

  it('says why it could not start, and starts no run', async () => {
    phone.refuse = 'denied'
    const { result } = renderHook(usePhoneRecordingTest)
    act(() => result.current.start())
    await waitFor(() => expect(result.current.gpsBlocked).toBe(true))
    expect(result.current.session).toBeNull()

    phone.refuse = 'gpsOff'
    act(() => result.current.start())
    await waitFor(() => expect(result.current.problem).toBe('gpsOff'))
  })
})
