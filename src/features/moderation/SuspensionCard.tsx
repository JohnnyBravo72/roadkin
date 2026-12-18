import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import { askReview, type MySuspension } from '../../lib/api/moderation'
import { useOnline } from '../../pwa/useOnline'
import { useMySuspension } from './useMySuspension'
import '../../screens/KinScreen.css'
import '../rideOut/RideOut.css'
import '../report/Report.css'
import './Moderation.css'

const MAX_NOTE = 500

function useDateTime() {
  const { i18n } = useTranslation()
  const format = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : i18n.language, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  return (at: string) => format.format(new Date(at))
}

/**
 * On Home while the rider's account is suspended (RK-108, DSA Art. 17): why, until when, what
 * still works, and a review, asked for once. Nothing else on Home changes: SOS stays as it is.
 */
export function SuspensionCard({ riderId }: { riderId: string }) {
  const { suspension, reload } = useMySuspension(riderId)
  if (!suspension) return null
  return <Suspended suspension={suspension} onChanged={reload} />
}

function Suspended({ suspension, onChanged }: { suspension: MySuspension; onChanged: () => void }) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const online = useOnline()
  const when = useDateTime()
  const id = useId()

  return (
    <section className="card suspension-card" aria-labelledby={id}>
      <h2 className="h-m suspension-card__title" id={id}>
        <Icon name="alert" />
        {t('suspension.title')}
      </h2>
      <p className="suspension-card__until">
        {suspension.until
          ? t('suspension.until', { date: when(suspension.until) })
          : t('suspension.forGood')}
      </p>
      <div>
        <h3 className="suspension-card__label">{t('suspension.why')}</h3>
        <p className="suspension-card__reason">{suspension.reason}</p>
      </div>
      <p className="screen-note">{t('suspension.rules')}</p>
      {suspension.reviewAnswer === 'kept' ? (
        <p className="screen-note">{t('suspension.kept')}</p>
      ) : suspension.reviewAskedAt ? (
        <p className="screen-note">
          {t('suspension.asked', { date: when(suspension.reviewAskedAt) })}
        </p>
      ) : (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={!online}
          onClick={() =>
            sheet.open(<ReviewSheet onChanged={onChanged} />, { label: t('suspension.ask') })
          }
        >
          {t('suspension.ask')}
        </button>
      )}
    </section>
  )
}

function ReviewSheet({ onChanged }: { onChanged: () => void }) {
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
    const result = await askReview(note)
    setBusy(false)
    if (!result.ok) {
      setProblem(
        t(result.error === 'network' ? 'suspension.errors.network' : 'suspension.errors.unknown'),
      )
      return
    }
    close()
    onChanged()
    if (result.value === 'sent') toast(t('suspension.sent'))
    else toast(t(`suspension.errors.${result.value}`), { icon: 'info' })
  }

  return (
    <div className="wrap kin-sheet report-sheet">
      <h2 className="h-m">{t('suspension.ask')}</h2>
      <p className="kin-note">{t('suspension.askIntro')}</p>
      <label className="profile-label" htmlFor={id}>
        {t('suspension.askNote')}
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
        {t('suspension.send')}
      </button>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
        {t('suspension.cancel')}
      </button>
    </div>
  )
}
