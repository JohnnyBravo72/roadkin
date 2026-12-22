import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { RowLink, RowList } from '../components/screen/RowLink'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'

/**
 * Settings › SOS and emergency: who receives my SOS (M6 task 6), the riders who may alert the rider,
 * emergency contacts (RK-089) and medical information (RK-211).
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
          <RowLink to={paths.sosFriends} icon="sos" label={t('sosFriends.title')} />
          <RowLink to={paths.sosAlertedBy} icon="users" label={t('sosRiders.title')} />
          <RowLink to={paths.sosContacts} icon="phone" label={t('contacts.title')} />
          <RowLink to={paths.sosMedical} icon="info" label={t('settings.sos.medical.title')} />
        </RowList>
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('settings.sos.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}
