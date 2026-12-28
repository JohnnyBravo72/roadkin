import { useTranslation } from 'react-i18next'
import { useSheet } from '../../components/sheet/sheetContext'
import { useHoldToActivate } from '../../components/sos/useHoldToActivate'
import { useToast } from '../../components/toast/toastContext'

/**
 * The recording screen's one control (D69): a full-width night bar at the bottom edge, held for 2
 * seconds. It looks nothing like SOS, which is at the opposite end of the screen.
 */
export function StopBar({ onStop }: { onStop: () => void }) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const toast = useToast()
  const { holding, ringRef, handlers } = useHoldToActivate({
    onHold: onStop,
    onHint: () => toast(t('record.stopHint'), { icon: 'clock' }),
    onConfirm: () =>
      sheet.open(<StopConfirm onStop={onStop} />, { label: t('record.stopConfirm') }),
  })
  return (
    <button
      type="button"
      className={holding ? 'record-stop is-holding' : 'record-stop'}
      {...handlers}
    >
      <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path ref={ringRef} d="M0 5H100" pathLength={100} />
      </svg>
      <span className="record-stop__square" aria-hidden="true" />
      <span>{t('record.stop')}</span>
    </button>
  )
}

/** For riders who can't hold, the keyboard and screen readers. */
function StopConfirm({ onStop }: { onStop: () => void }) {
  const { t } = useTranslation()
  const sheet = useSheet()
  return (
    <div className="wrap record-confirm">
      <h2 className="h-m">{t('record.stopConfirm')}</h2>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          sheet.close()
          onStop()
        }}
      >
        {t('record.stopNow')}
      </button>
      <button type="button" className="btn btn-ghost" onClick={sheet.close}>
        {t('record.keep')}
      </button>
    </div>
  )
}
