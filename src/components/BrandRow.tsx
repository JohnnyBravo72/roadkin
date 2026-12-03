import { useTranslation } from 'react-i18next'
import { LanguageSwitch } from './LanguageSwitch'
import './BrandRow.css'

/**
 * The first row of the screens before the app proper (intro, Sign in), level with the SOS pill:
 * the wordmark (prototype .brand), then the language switch just left of the space kept for SOS.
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
