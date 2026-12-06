import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { SubScreen } from '../components/screen/SubScreen'

/**
 * Settings › Units and language: the app's language. Distance joins when miles do (RK-030);
 * until then everything is in km.
 */
export function LanguageScreen() {
  const { t } = useTranslation()

  return (
    <SubScreen
      title={t('settings.language.title')}
      eyebrow={t('settings.title')}
      fallback={paths.settings}
    >
      <div className="card setting-row">
        <span id="settings-language" className="setting-row__label">
          {t('settings.language.app')}
        </span>
        <LanguageSwitch labelledBy="settings-language" />
      </div>
    </SubScreen>
  )
}
