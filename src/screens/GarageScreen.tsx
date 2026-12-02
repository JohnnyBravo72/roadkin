import { useTranslation } from 'react-i18next'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { AccountCard } from '../features/auth/AccountCard'
import { PlaceholderScreen } from './PlaceholderScreen'
import './GarageScreen.css'

export function GarageScreen() {
  const { t } = useTranslation()

  return (
    <PlaceholderScreen
      title={t('screens.garage.title')}
      eyebrow={t('screens.garage.eyebrow')}
      body={t('screens.garage.body')}
    >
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
