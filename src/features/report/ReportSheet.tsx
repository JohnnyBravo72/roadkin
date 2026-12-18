import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import type { KinApiResult } from '../../lib/api/kin'
import { REPORT_REASONS, type ReportAnswer, type ReportReason } from '../../lib/api/reports'
import { useOnline } from '../../pwa/useOnline'
import '../../screens/KinScreen.css'
import '../rideOut/RideOut.css'
import './Report.css'

export type SendReport = (reason: ReportReason, note: string) => Promise<KinApiResult<ReportAnswer>>

const MAX_NOTE = 500

/**
 * The report sheet (RK-106): a reason, an optional note, Send. The reporter hears only that it went;
 * the rider isn't told who. Not a way to get help: SOS is.
 */
export function ReportSheet({ title, send }: { title: string; send: SendReport }) {
  const { t } = useTranslation()
  const { close } = useSheet()
  const toast = useToast()
  const online = useOnline()
  const id = useId()
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function submit() {
    if (!reason) return
    setBusy(true)
    setProblem(null)
    const result = await send(reason, note)
    setBusy(false)
    if (!result.ok) return setProblem(t(`report.errors.${result.error}`))
    if (result.value !== 'sent') return setProblem(t(`report.errors.${result.value}`))
    close()
    toast(t('report.sent'), { icon: 'check' })
  }

  return (
    <div className="wrap kin-sheet report-sheet">
      <h2 className="h-m">{title}</h2>
      <p className="kin-note">{t('report.intro')}</p>
      <div className="report-reasons" role="radiogroup" aria-label={t('report.reason')}>
        {REPORT_REASONS.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            className="sos-choice"
            aria-checked={reason === value}
            onClick={() => setReason(value)}
          >
            {t(`report.reasons.${value}`)}
          </button>
        ))}
      </div>
      <label className="profile-label" htmlFor={id}>
        {t('report.note')}
      </label>
      <textarea
        id={id}
        className="ride-note"
        maxLength={MAX_NOTE}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <p className="kin-note">{t('report.private')}</p>
      {problem ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {problem}
        </p>
      ) : null}
      <button
        type="button"
        className="btn btn-primary"
        disabled={!reason || busy || !online}
        aria-busy={busy}
        onClick={() => void submit()}
      >
        {t('report.send')}
      </button>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
        {t('report.cancel')}
      </button>
      <p className="kin-note">{t('report.emergency')}</p>
    </div>
  )
}

/** A quiet "Report …" that opens the sheet. */
export function ReportButton({ label, send }: { label: string; send: SendReport }) {
  const sheet = useSheet()
  const online = useOnline()
  return (
    <button
      type="button"
      className="link-btn report-button"
      disabled={!online}
      onClick={() => sheet.open(<ReportSheet title={label} send={send} />, { label })}
    >
      {label}
    </button>
  )
}
