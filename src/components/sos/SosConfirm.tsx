import type { KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../icons/Icon'
import { useSheet } from '../sheet/sheetContext'
import { SosSheet } from './SosSheet'

/** A held-down Enter key repeats: it must not run straight through the confirm step. */
function ignoreKeyRepeat(event: KeyboardEvent<HTMLButtonElement>) {
  if (event.repeat) event.preventDefault()
}

/**
 * The confirm step instead of a hold, for keyboard and screen-reader users and riders who
 * can't hold. "Open SOS" takes focus and swaps the SOS sheet into the same sheet, so the
 * history entry and the way back are unchanged.
 */
export function SosConfirm() {
  const { t } = useTranslation()
  const sheet = useSheet()

  return (
    <div className="wrap sos-sheet">
      <span className="eyebrow sos-sheet__eyebrow">{t('sos.eyebrow')}</span>
      <h2 className="h-l">{t('sos.confirmTitle')}</h2>
      <p className="sos-sheet__text">{t('sos.confirmText')}</p>
      <button
        type="button"
        className="btn btn-sos"
        data-autofocus
        onKeyDown={ignoreKeyRepeat}
        onClick={() => sheet.open(<SosSheet />, { label: t('sos.sheetLabel') })}
      >
        <Icon name="sos" />
        {t('sos.confirm')}
      </button>
      <button type="button" className="btn btn-ghost" onClick={sheet.close}>
        {t('sos.cancel')}
      </button>
    </div>
  )
}
