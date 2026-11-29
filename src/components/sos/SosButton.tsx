import { useTranslation } from 'react-i18next'
import { useSheet } from '../sheet/sheetContext'
import { SosSheet } from './SosSheet'
import './Sos.css'

interface SosButtonProps {
  /** Slides the button away and makes it unreachable (Sign in). */
  hidden: boolean
}

/** Round red SOS button docked beside the tab bar. Opens the SOS sheet (placeholder until M5). */
export function SosButton({ hidden }: SosButtonProps) {
  const { t } = useTranslation()
  const sheet = useSheet()

  return (
    <button
      type="button"
      className={hidden ? 'sos is-hidden' : 'sos'}
      aria-label={t('sos.buttonLabel')}
      aria-haspopup="dialog"
      inert={hidden}
      onClick={() => sheet.open(<SosSheet />, { label: t('sos.sheetLabel') })}
    >
      {t('sos.button')}
    </button>
  )
}
