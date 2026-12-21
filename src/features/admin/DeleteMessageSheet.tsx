import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import { deleteReportedMessage } from '../../lib/api/moderation'
import { useOnline } from '../../pwa/useOnline'
import '../../screens/KinScreen.css'
import '../rideOut/RideOut.css'
import '../report/Report.css'

const MAX_REASON = 500

/**
 * A moderator deletes a reported message (task 12, part 3; RK-225): its text goes for everyone in
 * the chat. The reason is shown to its writer, who may ask for a review.
 */
export function DeleteMessageSheet({ report, onDone }: { report: string; onDone: () => void }) {
  const { t } = useTranslation()
  const { close } = useSheet()
  const toast = useToast()
  const online = useOnline()
  const id = useId()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function send() {
    if (!reason.trim()) return
    setBusy(true)
    setFailed(false)
    const result = await deleteReportedMessage(report, reason)
    setBusy(false)
    if (!result.ok) return setFailed(true)
    close()
    onDone()
    if (result.value === 'done') toast(t('admin.deleteMessage.done'))
    else
      toast(t(result.value === 'gone' ? 'admin.deleteMessage.gone' : 'admin.queue.notOpen'), {
        icon: 'info',
      })
  }

  return (
    <div className="wrap kin-sheet report-sheet">
      <h2 className="h-m">{t('admin.deleteMessage.title')}</h2>
      <p className="kin-note">{t('admin.deleteMessage.what')}</p>
      <label className="profile-label" htmlFor={id}>
        {t('admin.deleteMessage.reason')}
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
        {t('admin.deleteMessage.hint')}
      </p>
      {failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('admin.failed')}
        </p>
      ) : null}
      <button
        type="button"
        className="btn btn-primary"
        disabled={!reason.trim() || busy || !online}
        aria-busy={busy}
        onClick={() => void send()}
      >
        {t('admin.deleteMessage.send')}
      </button>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
        {t('admin.suspend.cancel')}
      </button>
    </div>
  )
}
