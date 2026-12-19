import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import { resetGroupDetail, type GroupPart } from '../../lib/api/moderation'
import { useOnline } from '../../pwa/useOnline'
import '../../screens/KinScreen.css'
import '../rideOut/RideOut.css'
import '../report/Report.css'

const MAX_REASON = 500

/**
 * A moderator resets one part of a reported group (task 9, RK-225): the name becomes neutral, the
 * description or photo goes. The reason is shown to the group's owner, who may ask for a review.
 */
export function ResetGroupSheet({
  report,
  parts,
  reported,
  onDone,
}: {
  report: string
  /** The parts the group has: a description or photo it lacks can't be reset. */
  parts: readonly GroupPart[]
  /** The part the report names, chosen at first. */
  reported: GroupPart | undefined
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { close } = useSheet()
  const toast = useToast()
  const online = useOnline()
  const id = useId()
  const [part, setPart] = useState<GroupPart | undefined>(
    reported && parts.includes(reported) ? reported : undefined,
  )
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function send() {
    if (!part || !reason.trim()) return
    setBusy(true)
    setFailed(false)
    const result = await resetGroupDetail(report, part, reason)
    setBusy(false)
    if (!result.ok) return setFailed(true)
    close()
    onDone()
    if (result.value === 'done') toast(t('admin.reset.done'))
    else toast(t('admin.queue.notOpen'), { icon: 'info' })
  }

  return (
    <div className="wrap kin-sheet report-sheet">
      <h2 className="h-m">{t('admin.reset.title')}</h2>
      <div className="report-reasons" role="radiogroup" aria-label={t('admin.reset.which')}>
        {parts.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            className="sos-choice"
            aria-checked={part === value}
            onClick={() => setPart(value)}
          >
            {t(`admin.reset.parts.${value}`)}
          </button>
        ))}
      </div>
      <p className="kin-note">{part ? t(`admin.reset.what.${part}`) : null}</p>
      <label className="profile-label" htmlFor={id}>
        {t('admin.reset.reason')}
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
        {t('admin.reset.hint')}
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
        disabled={!part || !reason.trim() || busy || !online}
        aria-busy={busy}
        onClick={() => void send()}
      >
        {t('admin.reset.send')}
      </button>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
        {t('admin.suspend.cancel')}
      </button>
    </div>
  )
}
