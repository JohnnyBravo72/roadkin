import { useTranslation } from 'react-i18next'
import { LanguageSwitch } from './LanguageSwitch'
import './BrandRow.css'

/**
 * The first row of the screens before the rider is in the app (intro, Sign in): the wordmark
 * (prototype .brand), and the language switch at the right end (no SOS pill on these screens).
 */
export function BrandRow() {
  const { t } = useTranslation()
  return (
    <div className="first-row brand-row">
      <p className="brand-row__wordmark">
        {t('app.brandRoad')}
        <span>{t('app.brandKin')}</span>
      </p>
      <LanguageSwitch />
    </div>
  )
}
