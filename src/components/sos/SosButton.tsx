import { strings } from '../../i18n/strings'
import { useSheet } from '../sheet/sheetContext'
import { SosSheet } from './SosSheet'
import './Sos.css'

interface SosButtonProps {
  /** Slides the button away and makes it unreachable (Sign in). */
  hidden: boolean
}

/** Round red SOS button docked beside the tab bar. Opens the SOS sheet (placeholder until M5). */
export function SosButton({ hidden }: SosButtonProps) {
  const sheet = useSheet()

  return (
    <button
      type="button"
      className={hidden ? 'sos is-hidden' : 'sos'}
      aria-label={strings.sos.buttonLabel}
      aria-haspopup="dialog"
      inert={hidden}
      onClick={() => sheet.open(<SosSheet />, { label: strings.sos.sheetLabel })}
    >
      {strings.sos.button}
    </button>
  )
}
