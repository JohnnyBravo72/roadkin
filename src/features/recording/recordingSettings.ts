/** Settings › Ride and recording (RK-213), kept on this phone. A recording always ends (D64). */
export interface RecordingSettings {
  stopAfterMin: 30 | 60
  autoPause: boolean
}

const KEY = 'roadkin.recording'

export function recordingSettings(): RecordingSettings {
  let kept: Partial<RecordingSettings> = {}
  try {
    kept = (JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}) as Partial<RecordingSettings>
  } catch {
    // Not ours: the defaults.
  }
  return { stopAfterMin: kept.stopAfterMin === 60 ? 60 : 30, autoPause: kept.autoPause !== false }
}

export function saveRecordingSettings(settings: RecordingSettings): void {
  localStorage.setItem(KEY, JSON.stringify(settings))
}
