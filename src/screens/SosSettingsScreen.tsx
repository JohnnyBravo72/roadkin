import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { RowLink, RowList } from '../components/screen/RowLink'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'

/**
 * Settings › SOS and emergency: medical information (RK-211). Emergency contacts and Who receives my
 * SOS join when they work (M6 tasks 2 and 6, D39).
 */
export function SosSettingsScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()

  return (
    <SubScreen
      title={t('settings.sos.title')}
      eyebrow={t('settings.title')}
      fallback={paths.settings}
    >
      {status === 'signedIn' ? (
        <RowList>
          <RowLink to={paths.sosMedical} icon="info" label={t('settings.sos.medical.title')} />
        </RowList>
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('settings.sos.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}
