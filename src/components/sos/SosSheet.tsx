import { useTranslation } from 'react-i18next'
import { Icon } from '../icons/Icon'

/**
 * Placeholder SOS sheet. It sends nothing and says so. "Call 112" is always shown and
 * RoadKin never claims to replace emergency services (CLAUDE.md guardrail).
 */
export function SosSheet() {
  const { t } = useTranslation()

  return (
    <div className="wrap sos-sheet">
      <span className="eyebrow sos-sheet__eyebrow">{t('sos.eyebrow')}</span>
      <h2 className="h-l">{t('sos.title')}</h2>
      <p className="sos-sheet__text">{t('sos.placeholder')}</p>
      <a className="btn btn-sos" href="tel:112">
        <Icon name="sos" />
        {t('sos.call112')}
      </a>
      <p className="sos-sheet__note">
        <strong>{t('sos.noteStrong')}</strong> {t('sos.note')}
      </p>
    </div>
  )
}
