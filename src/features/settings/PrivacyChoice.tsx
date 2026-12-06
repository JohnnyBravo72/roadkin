import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../components/toast/toastContext'
import { savePrivacy, type PrivacySettings, type ProfileErrorKey } from '../../lib/api/profile'
import { useOnline } from '../../pwa/useOnline'
import { ChoiceGroup } from '../profile/ChoiceGroup'
import { ProfileMessage } from '../profile/ProfileMessage'
import { useMyProfile } from '../profile/useMyProfile'
import { usePrivacyChoices, type PrivacySetting } from './privacyChoices'

interface PrivacyChoiceProps {
  riderId: string
  setting: PrivacySetting
}

/** One privacy setting as radio rows; a pick is saved at once (Settings › Privacy › …). */
export function PrivacyChoice({ riderId, setting }: PrivacyChoiceProps) {
  const { t } = useTranslation()
  const { state, retry } = useMyProfile(riderId)

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('profile.loading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <>
        <ProfileMessage error={state.error === 'network' ? 'network' : 'loadFailed'} />
        <button type="button" className="btn btn-ghost" onClick={retry}>
          {t('profile.retry')}
        </button>
      </>
    )
  }
  return <ChoiceForm riderId={riderId} setting={setting} saved={state.profile[setting]} />
}

function ChoiceForm({
  riderId,
  setting,
  saved,
}: PrivacyChoiceProps & { saved: PrivacySettings[PrivacySetting] }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const { title, choices, note } = usePrivacyChoices()[setting]
  const [value, setValue] = useState<string>(saved)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ProfileErrorKey | null>(null)

  async function pick(next: string) {
    if (next === value || busy) return
    const before = value
    setValue(next)
    setBusy(true)
    setError(null)
    const result = await savePrivacy(riderId, { [setting]: next } as Partial<PrivacySettings>)
    setBusy(false)
    if (result.ok) {
      toast(t('settings.saved'))
    } else {
      setValue(before)
      setError(result.error)
    }
  }

  return (
    <>
      <ChoiceGroup<string>
        legend={title}
        legendHidden
        name={setting}
        choices={choices}
        value={value}
        onChange={(next) => void pick(next)}
        disabled={!online}
        note={note}
      />
      <ProfileMessage error={error} />
      {online ? null : <p className="screen-note">{t('settings.offline')}</p>}
    </>
  )
}
