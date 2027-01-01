import { beforeEach, describe, expect, it } from 'vitest'
import { recordingSettings, saveRecordingSettings } from './recordingSettings'

beforeEach(() => localStorage.clear())

describe('Ride and recording settings', () => {
  it('start with auto-pause, and keep what the rider chose', () => {
    expect(recordingSettings()).toEqual({ autoPause: true })
    saveRecordingSettings({ autoPause: false })
    expect(recordingSettings()).toEqual({ autoPause: false })
  })

  it('ignore how long a stop may last, as older versions kept it, and anything unreadable', () => {
    localStorage.setItem('roadkin.recording', '{"stopAfterMin":60,"autoPause":false}')
    expect(recordingSettings()).toEqual({ autoPause: false })
    for (const kept of ['{"stopAfterMin":30}', 'null', 'nonsense']) {
      localStorage.setItem('roadkin.recording', kept)
      expect(recordingSettings()).toEqual({ autoPause: true })
    }
  })
})
