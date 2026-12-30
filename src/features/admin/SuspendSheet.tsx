import { useId, useState } from 'react'
import type { KinErrorKey } from '../../lib/api/kin'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import { SUSPENSION_DAYS, suspendRider, type SuspensionDays } from '../../lib/api/moderation'
import { useOnline } from '../../pwa/useOnline'
import '../../screens/KinScreen.css'
import '../rideOut/RideOut.css'
import '../report/Report.css'

const MAX_REASON = 500

/** How long, and why (shown in the rider's account). The database checks both again. */
export function SuspendSheet({
  report,
  name,
  onDone,
}: {
  report: string
  name: string
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { close } = useSheet()
  const toast = useToast()
  const online = useOnline()
  const id = useId()
  const [days, setDays] = useState<SuspensionDays | undefined>(undefined)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<KinErrorKey | null>(null)

  async function send() {
    if (days === undefined || !reason.trim()) return
    setBusy(true)
    setFailed(null)
    const result = await suspendRider(report, reason, days)
    setBusy(false)
    if (!result.ok) return setFailed(result.error)
    close()
    onDone()
    if (result.value === 'done') toast(t('admin.queue.suspended'))
    else toast(t('admin.queue.notOpen'), { icon: 'info' })
  }

  return (
    <div className="wrap kin-sheet report-sheet">
      <h2 className="h-m">{t('admin.suspend.title', { name })}</h2>
      <div className="report-reasons" role="radiogroup" aria-label={t('admin.suspend.howLong')}>
        {SUSPENSION_DAYS.map((value) => (
          <button
            key={value ?? 'forGood'}
            type="button"
            role="radio"
            className="sos-choice"
            aria-checked={days === value}
            onClick={() => setDays(value)}
          >
            {value === null
              ? t('admin.suspend.forGood')
              : t('admin.suspend.days', { count: value })}
          </button>
        ))}
      </div>
      <label className="profile-label" htmlFor={id}>
        {t('admin.suspend.reason')}
      </label>
      <textarea
        id={id}
        className="ride-note"
        maxLength={MAX_REASON}
        value={reason}
        aria-describedby={`${id}-hint`}
        onChange={(event) => setReason(event.target.value)}
      />
      <p className="kin-note" id={`${id}-hint`}>
        {t('admin.suspend.hint')}
      </p>
      {failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {failed === 'staff' ? t('kin.errors.staff') : t('admin.failed')}
        </p>
      ) : null}
      <button
        type="button"
        className="btn btn-primary"
        disabled={days === undefined || !reason.trim() || busy || !online}
        aria-busy={busy}
        onClick={() => void send()}
      >
        {t('admin.suspend.send')}
      </button>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
        {t('admin.suspend.cancel')}
      </button>
    </div>
  )
}
