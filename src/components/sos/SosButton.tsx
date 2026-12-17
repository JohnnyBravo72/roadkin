import { useTranslation } from 'react-i18next'
import { useRiding } from '../../features/riding/ridingContext'
import { useSheet } from '../sheet/sheetContext'
import { useToast } from '../toast/toastContext'
import { SosConfirm } from './SosConfirm'
import { SosSheet } from './SosSheet'
import { useHoldToActivate } from './useHoldToActivate'
import './Sos.css'

/**
 * The hold ring: the pill's outline (--sos-pill-w × --sos-pill-h) plus 5 px all round, starting at
 * the top centre and running clockwise. pathLength 100 makes progress a percentage. In riding mode
 * the pill is larger (src/styles/tokens.css).
 */
const RING = { box: '0 0 74 54', path: 'M37 2H47A25 25 0 0 1 47 52H27A25 25 0 0 1 27 2Z' }
const RIDING_RING = { box: '0 0 106 70', path: 'M53 2H71A33 33 0 0 1 71 68H35A33 33 0 0 1 35 2Z' }

/**
 * The red SOS pill, level with every app screen's first row, top right (DESIGN.md §4); not on the
 * intro or Sign in. The shell draws it once; screens keep the right of their first row free for
 * it. Hold it for 2 s to
 * open SOS: a ring fills
 * around it and the phone gives a haptic tick. A quick tap only shows "Hold to call for help";
 * a second tap soon after, Enter or Space, or a screen reader's activation opens a confirm step.
 * SOS itself is a placeholder until M6: it sends nothing, and always offers Call 112.
 */
export function SosButton() {
  const { t } = useTranslation()
  const sheet = useSheet()
  const toast = useToast()
  const ring = useRiding().riding ? RIDING_RING : RING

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
      {t('sos.button')}
      <svg className="sos__ring" viewBox={ring.box} aria-hidden="true" focusable="false">
        <path className="sos__ring-track" d={ring.path} pathLength={100} />
        <path ref={ringRef} className="sos__ring-fill" d={ring.path} pathLength={100} />
      </svg>
    </button>
  )
}
