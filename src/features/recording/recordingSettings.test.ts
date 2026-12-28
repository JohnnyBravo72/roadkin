import { beforeEach, describe, expect, it } from 'vitest'
import { recordingSettings, saveRecordingSettings } from './recordingSettings'

beforeEach(() => localStorage.clear())

describe('Ride and recording settings', () => {
  it('start with 30 minutes and auto-pause, and keep what the rider chose', () => {
    expect(recordingSettings()).toEqual({ stopAfterMin: 30, autoPause: true })
    saveRecordingSettings({ stopAfterMin: 60, autoPause: false })
    expect(recordingSettings()).toEqual({ stopAfterMin: 60, autoPause: false })
  })

  it('never let a recording run without an end (D64)', () => {
    for (const kept of ['{"stopAfterMin":0}', '{"stopAfterMin":100000}', 'null', 'nonsense']) {
      localStorage.setItem('roadkin.recording', kept)
      expect(recordingSettings().stopAfterMin).toBe(30)
    }
  })
})
