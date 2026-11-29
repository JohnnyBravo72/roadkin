import { strings } from '../../i18n/strings'
import { Icon } from '../icons/Icon'

/**
 * Placeholder SOS sheet. It sends nothing and says so. "Call 112" is always shown and
 * RoadKin never claims to replace emergency services (CLAUDE.md guardrail).
 */
export function SosSheet() {
  const t = strings.sos

  return (
    <div className="wrap sos-sheet">
      <span className="eyebrow sos-sheet__eyebrow">{t.eyebrow}</span>
      <h2 className="h-l">{t.title}</h2>
      <p className="sos-sheet__text">{t.placeholder}</p>
      <a className="btn btn-sos" href="tel:112">
        <Icon name="sos" />
        {t.call112}
      </a>
      <p className="sos-sheet__note">
        <strong>{t.noteStrong}</strong> {t.note}
      </p>
    </div>
  )
}
