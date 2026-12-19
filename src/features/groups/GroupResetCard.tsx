import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import { useToast } from '../../components/toast/toastContext'
import { askGroupResetReview, type GroupReset } from '../../lib/api/groups'
import { useOnline } from '../../pwa/useOnline'
import { useMyGroupResets } from './useGroups'
import '../../screens/KinScreen.css'
import '../rideOut/RideOut.css'
import './Groups.css'

const MAX_NOTE = 500

/**
 * For the owner, on the group's page (task 9, RK-225): what a moderator changed and why, and Ask
 * for a review, once; then that it was asked, and how it was answered.
 */
export function GroupResetCard({ groupId }: { groupId: string }) {
  const { t } = useTranslation()
  const { state, reload } = useMyGroupResets(groupId, true)
  if (state.status !== 'ready' || state.value.length === 0) return null
  const reset = state.value[0]
  return (
    <section className="card kin-card group-reset" aria-labelledby="group-reset">
      <h2 className="h-m" id="group-reset">
        {t(`groups.reset.title.${reset.part}`)}
      </h2>
      <p className="kin-note">{t('groups.reset.why', { reason: reset.reason })}</p>
      {reset.reviewAnswer ? (
        <p className="kin-note">{t(`groups.reset.answer.${reset.reviewAnswer}`)}</p>
      ) : reset.reviewAskedAt ? (
        <p className="kin-note">{t('groups.reset.asked')}</p>
      ) : (
        <AskButton reset={reset} onSent={reload} />
      )}
    </section>
  )
}

function AskButton({ reset, onSent }: { reset: GroupReset; onSent: () => void }) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const online = useOnline()
  return (
    <button
      type="button"
      className="btn btn-ghost group-create"
      disabled={!online}
      onClick={() =>
        sheet.open(<AskSheet reset={reset} onSent={onSent} />, { label: t('groups.reset.ask') })
      }
    >
      {t('groups.reset.ask')}
    </button>
  )
}

function AskSheet({ reset, onSent }: { reset: GroupReset; onSent: () => void }) {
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
    const result = await askGroupResetReview(reset.id, note)
    setBusy(false)
    if (!result.ok) return setProblem(t(`groups.errors.${result.error}`))
    if (result.value === 'none') return setProblem(t('groups.reset.none'))
    close()
    toast(t(result.value === 'sent' ? 'groups.reset.sent' : 'groups.reset.asked'))
    onSent()
  }

  return (
    <div className="wrap kin-sheet report-sheet">
      <h2 className="h-m">{t('groups.reset.ask')}</h2>
      <p className="kin-note">{t('groups.reset.askIntro')}</p>
      <label className="profile-label" htmlFor={id}>
        {t('groups.reset.note')}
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
        {t('groups.reset.send')}
      </button>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
        {t('groups.join.cancel')}
      </button>
    </div>
  )
}
