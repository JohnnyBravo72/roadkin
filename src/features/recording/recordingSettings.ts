/**
 * Settings › Ride and recording (RK-213), kept on this phone. How long a stop may last isn't one
 * (D97, 1 Jan 2027): a `stopAfterMin` kept by an older version is ignored.
 */
export interface RecordingSettings {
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
  return { autoPause: kept.autoPause !== false }
}

export function saveRecordingSettings(settings: RecordingSettings): void {
  localStorage.setItem(KEY, JSON.stringify(settings))
}
