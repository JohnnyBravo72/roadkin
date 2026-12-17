import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { RowLink, RowList } from '../components/screen/RowLink'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'

/**
 * Settings › SOS and emergency: emergency contacts (RK-089) and medical information (RK-211). Who
 * receives my SOS joins when something is sent (M6 task 6, D39).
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
          <RowLink to={paths.sosContacts} icon="users" label={t('contacts.title')} />
          <RowLink to={paths.sosMedical} icon="info" label={t('settings.sos.medical.title')} />
        </RowList>
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('settings.sos.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}
