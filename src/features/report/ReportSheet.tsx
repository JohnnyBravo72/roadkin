import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import { plainError, type KinApiResult } from '../../lib/api/kin'
import { REPORT_REASONS, type ReportAnswer, type ReportReason } from '../../lib/api/reports'
import { useOnline } from '../../pwa/useOnline'
import '../../screens/KinScreen.css'
import '../rideOut/RideOut.css'
import './Report.css'

export type SendReport = (
  reason: ReportReason,
  note: string,
  part: string | null,
) => Promise<KinApiResult<ReportAnswer>>

/** What the report may be about, a part of a group (task 9): the value sent, and its label. */
export interface ReportPart {
  value: string
  label: string
}

const MAX_NOTE = 500

/**
 * The report sheet (RK-106): a reason, an optional note, Send. The reporter hears only that it went;
 * the rider isn't told who. Not a way to get help: SOS is.
 */
export function ReportSheet({
  title,
  send,
  parts,
  about,
}: {
  title: string
  send: SendReport
  /** "What is wrong", for a group: one of these, or the whole thing (null). */
  parts?: readonly ReportPart[]
  /** What the moderators will see, for a message (task 12). */
  about?: string
}) {
  const { t } = useTranslation()
  const { close } = useSheet()
  const toast = useToast()
  const online = useOnline()
  const id = useId()
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [part, setPart] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function submit() {
    if (!reason) return
    setBusy(true)
    setProblem(null)
    const result = await send(reason, note, part)
    setBusy(false)
    if (!result.ok) return setProblem(t(`report.errors.${plainError(result.error)}`))
    if (result.value !== 'sent') return setProblem(t(`report.errors.${result.value}`))
    close()
    toast(t('report.sent'), { icon: 'check' })
  }

  return (
    <div className="wrap kin-sheet report-sheet">
      <h2 className="h-m">{title}</h2>
      <p className="kin-note">{t('report.intro')}</p>
      {about ? <p className="kin-note">{about}</p> : null}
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
      {parts ? (
        <>
          <span className="profile-label" id={`${id}-part`}>
            {t('report.part')}
          </span>
          <div className="report-reasons" role="radiogroup" aria-labelledby={`${id}-part`}>
            {[...parts, { value: null, label: t('report.partWhole') }].map((choice) => (
              <button
                key={choice.value ?? 'whole'}
                type="button"
                role="radio"
                className="sos-choice"
                aria-checked={part === choice.value}
                onClick={() => setPart(choice.value)}
              >
                {choice.label}
              </button>
            ))}
          </div>
        </>
      ) : null}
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
export function ReportButton({
  label,
  send,
  parts,
}: {
  label: string
  send: SendReport
  parts?: readonly ReportPart[]
}) {
  const sheet = useSheet()
  const online = useOnline()
  return (
    <button
      type="button"
      className="link-btn report-button"
      disabled={!online}
      onClick={() => sheet.open(<ReportSheet title={label} send={send} parts={parts} />, { label })}
    >
      {label}
    </button>
  )
}
