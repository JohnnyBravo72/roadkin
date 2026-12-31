import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { SubScreen } from '../components/screen/SubScreen'
import { SwitchRow } from '../components/screen/SwitchRow'
import { inNativeApp } from '../lib/nativeApp'
import { ChoiceGroup } from '../features/profile/ChoiceGroup'
import {
  recordingSettings,
  saveRecordingSettings,
  type RecordingSettings,
} from '../features/recording/recordingSettings'

/** Settings › Ride and recording (RK-213; D64, D69), for this phone; from the next ride on. */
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
      <ChoiceGroup
        legend={t(inApp ? 'settings.recording.rest' : 'settings.recording.stop')}
        name="stop-after"
        choices={(['30', '60'] as const).map((minutes) => ({
          value: minutes,
          label: t('settings.recording.after', { minutes }),
        }))}
        value={String(settings.stopAfterMin) as '30' | '60'}
        onChange={(minutes) => change({ stopAfterMin: minutes === '60' ? 60 : 30 })}
        note={t(inApp ? 'settings.recording.restNote' : 'settings.recording.stopNote')}
      />
      <div className="card card--flush">
        <SwitchRow
          label={t('settings.recording.pause')}
          hint={t('settings.recording.pauseHint')}
          checked={settings.autoPause}
          disabled={false}
          onChange={(autoPause) => change({ autoPause })}
        />
      </div>
      <p className="screen-note">{t(inApp ? 'record.phone.note' : 'record.sheet.note')}</p>
    </SubScreen>
  )
}
