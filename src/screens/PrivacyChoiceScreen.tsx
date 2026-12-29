import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { PrivacyChoice } from '../features/settings/PrivacyChoice'
import { usePrivacyChoices, type PrivacySetting } from '../features/settings/privacyChoices'

/** Settings › Privacy › one setting (My profile, My rides, My bikes, My quests and badges, Who can find me). */
export function PrivacyChoiceScreen({ setting }: { setting: PrivacySetting }) {
  const { t } = useTranslation()
  const { status, user } = useAuth()
  const { title } = usePrivacyChoices()[setting]

  return (
    <SubScreen title={title} eyebrow={t('settings.privacy.title')} fallback={paths.privacy}>
      {status === 'signedIn' && user ? (
        <PrivacyChoice riderId={user.id} setting={setting} />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('settings.privacy.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}
