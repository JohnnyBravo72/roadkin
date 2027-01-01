import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { SubScreen } from '../components/screen/SubScreen'
import { SwitchRow } from '../components/screen/SwitchRow'
import { inNativeApp } from '../lib/nativeApp'
import {
  recordingSettings,
  saveRecordingSettings,
  type RecordingSettings,
} from '../features/recording/recordingSettings'

/** Settings › Ride and recording (RK-213; D64, D69, D97), for this phone; from the next ride on. */
export function RecordingSettingsScreen() {
  const { t } = useTranslation()
  const inApp = inNativeApp()
  const [settings, setSettings] = useState(recordingSettings)
  function change(next: Partial<RecordingSettings>) {
    const all = { ...settings, ...next }
    saveRecordingSettings(all)
    setSettings(all)
  }
  return (
    <SubScreen
      title={t('settings.recording.title')}
      eyebrow={t('settings.title')}
      intro={t('settings.recording.intro')}
      fallback={paths.settings}
    >
      <div className="card card--flush">
        <SwitchRow
          label={t('settings.recording.pause')}
          hint={t('settings.recording.pauseHint')}
          checked={settings.autoPause}
          disabled={false}
          onChange={(autoPause) => change({ autoPause })}
        />
      </div>
      <p className="screen-note">
        {t(inApp ? 'settings.recording.restNote' : 'settings.recording.stopNote')}
      </p>
      <p className="screen-note">{t(inApp ? 'record.phone.note' : 'record.sheet.note')}</p>
    </SubScreen>
  )
}
