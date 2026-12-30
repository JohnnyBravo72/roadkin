import { useId, useState } from 'react'
import { plainError } from '../../lib/api/kin'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import { askReportReview } from '../../lib/api/reports'
import { useOnline } from '../../pwa/useOnline'
import '../../screens/KinScreen.css'
import '../rideOut/RideOut.css'
import './Report.css'

const MAX_NOTE = 500

/**
 * The reporter disagrees with what a moderator decided (DSA Art. 16(5), 20; the owner's change of
 * 18 Dec 2026): once per report, from the inbox entry that told them, with an optional note.
 * Another way to challenge a decision comes with February's legal check.
 */
function AskAgainSheet({ entryId }: { entryId: string }) {
  const { t } = useTranslation()
  const { close } = useSheet()
  const toast = useToast()
  const online = useOnline()
  const id = useId()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function send() {
    setBusy(true)
    setProblem(null)
    const result = await askReportReview(entryId, note)
    setBusy(false)
    if (!result.ok) return setProblem(t(`report.errors.${plainError(result.error)}`))
    if (result.value !== 'sent') return setProblem(t(`report.again.${result.value}`))
    close()
    toast(t('report.again.sent'), { icon: 'check' })
  }

  return (
    <div className="wrap kin-sheet report-sheet">
      <h2 className="h-m">{t('report.again.title')}</h2>
      <p className="kin-note">{t('report.again.intro')}</p>
      <label className="profile-label" htmlFor={id}>
        {t('report.again.note')}
      </label>
      <textarea
        id={id}
        className="ride-note"
        maxLength={MAX_NOTE}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      {problem ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {problem}
        </p>
      ) : null}
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || !online}
        aria-busy={busy}
        onClick={() => void send()}
      >
        {t('report.again.send')}
      </button>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
        {t('report.again.cancel')}
      </button>
    </div>
  )
}

/** A quiet "Disagree? Ask for another look" under the inbox entry. */
export function AskAgainButton({ entryId }: { entryId: string }) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const online = useOnline()
  return (
    <button
      type="button"
      className="link-btn report-button"
      disabled={!online}
      onClick={() =>
        sheet.open(<AskAgainSheet entryId={entryId} />, { label: t('report.again.title') })
      }
    >
      {t('report.again.button')}
    </button>
  )
}
