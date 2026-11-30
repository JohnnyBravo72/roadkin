import { useTranslation } from 'react-i18next'
import { Icon } from '../icons/Icon'
import { useSheet } from '../sheet/sheetContext'
import { useToast } from '../toast/toastContext'
import { SosConfirm } from './SosConfirm'
import { SosSheet } from './SosSheet'
import { useHoldToActivate } from './useHoldToActivate'
import './Sos.css'

/**
 * The hold ring: the pill's outline (--sos-pill-w × --sos-pill-h, 96 × 44) plus 5 px all round,
 * starting at the top centre and running clockwise. pathLength 100 makes progress a percentage.
 */
const RING_PATH = 'M53 2H79A25 25 0 0 1 79 52H27A25 25 0 0 1 27 2Z'

/**
 * The red SOS pill in the top bar (DESIGN.md §4). Hold it for 2 s to open SOS: a ring fills
 * around it and the phone gives a haptic tick. A quick tap only shows "Hold to call for help";
 * a second tap soon after, Enter or Space, or a screen reader's activation opens a confirm step.
 * SOS itself is a placeholder until M5: it sends nothing, and always offers Call 112.
 */
export function SosButton() {
  const { t } = useTranslation()
  const sheet = useSheet()
  const toast = useToast()

  const { holding, ringRef, handlers } = useHoldToActivate({
    onHold: () => sheet.open(<SosSheet />, { label: t('sos.sheetLabel') }),
    onHint: () => toast(t('sos.holdHint'), { icon: 'clock' }),
    onConfirm: () => sheet.open(<SosConfirm />, { label: t('sos.confirmTitle') }),
  })

  return (
    <button
      type="button"
      className={holding ? 'sos is-holding' : 'sos'}
      aria-label={t('sos.buttonLabel')}
      aria-haspopup="dialog"
      {...handlers}
    >
      <Icon name="sos" />
      {t('sos.button')}
      <svg className="sos__ring" viewBox="0 0 106 54" aria-hidden="true" focusable="false">
        <path className="sos__ring-track" d={RING_PATH} pathLength={100} />
        <path ref={ringRef} className="sos__ring-fill" d={RING_PATH} pathLength={100} />
      </svg>
    </button>
  )
}
