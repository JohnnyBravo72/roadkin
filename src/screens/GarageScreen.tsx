import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { PlaceholderScreen } from './PlaceholderScreen'
import './GarageScreen.css'

export function GarageScreen() {
  const { t } = useTranslation()
  const navigate = useNavigate()

  return (
    <PlaceholderScreen
      title={t('screens.garage.title')}
      eyebrow={t('screens.garage.eyebrow')}
      body={t('screens.garage.body')}
    >
      <div className="card setting-row">
        <span id="garage-language" className="setting-row__label">
          {t('language.label')}
        </span>
        <LanguageSwitch labelledBy="garage-language" />
      </div>
      {/* Placeholder sign-out: real accounts arrive in M1. Replace so Back doesn't undo it. */}
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => void navigate(paths.signIn, { replace: true })}
      >
        <Icon name="logout" />
        {t('screens.garage.signOut')}
      </button>
    </PlaceholderScreen>
  )
}
