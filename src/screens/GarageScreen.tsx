import { useTranslation } from 'react-i18next'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { AccountCard } from '../features/auth/AccountCard'
import { useAuth } from '../features/auth/authContext'
import { ProfileCard } from '../features/profile/ProfileCard'
import { PlaceholderScreen } from './PlaceholderScreen'
import './GarageScreen.css'

export function GarageScreen() {
  const { t } = useTranslation()
  const { status, user } = useAuth()

  return (
    <PlaceholderScreen
      title={t('screens.garage.title')}
      eyebrow={t('screens.garage.eyebrow')}
      body={t('screens.garage.body')}
    >
      {status === 'signedIn' && user ? <ProfileCard riderId={user.id} /> : null}
      <AccountCard />
      <div className="card setting-row">
        <span id="garage-language" className="setting-row__label">
          {t('language.label')}
        </span>
        <LanguageSwitch labelledBy="garage-language" />
      </div>
    </PlaceholderScreen>
  )
}
