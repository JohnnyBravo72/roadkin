import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import {
  answerCheckinReview,
  checkinReviewQueue,
  stuckReviews,
  type QuestReview,
} from '../../lib/api/checkinReview'
import { useOnline } from '../../pwa/useOnline'
import { inLanguage } from '../quests/questText'
import { ReportedPhoto } from './ReportedPhoto'

const MAX_REASON = 500

/**
 * Quests waiting for a check of their flagged check-ins (M10 task 5, RK-191): for each, the rider,
 * the quest and its check-ins (checkpoint, time, distance and accuracy, the flags; for travel how
 * far and how long from the previous check-in, never a speed), their photos one tap away (in the
 * audit log, 60-second link), and Approve or Reject with a reason the rider sees.
 */
export function CheckinReviews() {
  const { t } = useTranslation()
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'error' } | { status: 'ready'; reviews: QuestReview[] }
  >({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void checkinReviewQueue().then((result) => {
      if (!current) return
      setState(result.ok ? { status: 'ready', reviews: result.value } : { status: 'error' })
    })
    return () => {
      current = false
    }
  }, [attempt])

  if (state.status === 'loading') return null
  if (state.status === 'error') {
    return (
      <section className="admin-section" aria-labelledby="admin-checkins">
        <h2 className="h-m" id="admin-checkins">
          {t('admin.checkins.title')}
        </h2>
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('admin.failed')}
        </p>
      </section>
    )
  }
  if (state.reviews.length === 0) return null
  return (
    <section className="admin-section" aria-labelledby="admin-checkins">
      <h2 className="h-m" id="admin-checkins">
        {t('admin.checkins.title')}
      </h2>
      <p className="screen-note">{t('admin.checkins.intro')}</p>
      <ul className="mod-list">
        {state.reviews.map((review) => (
          <ReviewCard
            key={review.runId}
            review={review}
            onChanged={() => setAttempt((n) => n + 1)}
          />
        ))}
      </ul>
    </section>
  )
}

/** The staff member's own quests that nobody else can review: said, never left silently (D92). */
export function StuckReviews() {
  const { t, i18n } = useTranslation()
  const [stuck, setStuck] = useState<{ runId: string; questTitle: Record<string, string> }[]>([])

  useEffect(() => {
    let current = true
    void stuckReviews().then((result) => {
      if (current && result.ok) setStuck(result.value)
    })
    return () => {
      current = false
    }
  }, [])

  if (stuck.length === 0) return null
  return (
    <section className="admin-section" aria-labelledby="admin-stuck">
      <h2 className="h-m" id="admin-stuck">
        {t('admin.checkins.stuck.title')}
      </h2>
      <div className="form-msg" role="status">
        <Icon name="alert" />
        <span>
          {t('admin.checkins.stuck.text', {
            quests: new Intl.ListFormat(i18n.language).format(
              stuck.map(({ questTitle }) => inLanguage(questTitle, i18n.language)),
            ),
          })}
        </span>
      </div>
    </section>
  )
}

function ReviewCard({ review, onChanged }: { review: QuestReview; onChanged: () => void }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const id = useId()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [sure, setSure] = useState(false)
  const [reason, setReason] = useState('')
  const lang = i18n.language
  const when = (iso: string) =>
    new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso))

  async function answer(approve: boolean) {
    setBusy(true)
    setFailed(false)
    const result = await answerCheckinReview(review.runId, approve, reason)
    setBusy(false)
    if (!result.ok) return setFailed(true)
    toast(t(`admin.checkins.${result.value}`), { icon: 'check' })
    onChanged()
  }

  return (
    <li className="card mod-card">
      <p className="mod-card__meta">
        {t('admin.checkins.quest', {
          title: inLanguage(review.questTitle, lang),
          count: review.questPoints,
        })}
      </p>
      <h3 className="mod-card__who">
        {review.riderName ?? t('kin.aRider')}
        {review.riderHandle ? (
          <span className="mod-card__handle">@{review.riderHandle}</span>
        ) : null}
      </h3>
      <ol className="mod-messages">
        {review.checkins.map((checkin) => (
          <li
            key={checkin.id}
            className={
              checkin.flags.length ? 'mod-messages__item is-reported' : 'mod-messages__item'
            }
          >
            <p className="mod-card__meta">
              {checkin.position}. {inLanguage(checkin.name, lang)} ·{' '}
              <time dateTime={checkin.at}>{when(checkin.at)}</time>
            </p>
            <p className="mod-card__line">
              {t('admin.checkins.reading', {
                distance: checkin.distance,
                accuracy: checkin.accuracy,
              })}
            </p>
            {checkin.flags.map((flag) => (
              <p key={flag} className="mod-card__line mod-card__line--sun">
                {flag === 'travel' && checkin.previousKm !== null
                  ? t('admin.checkins.travel', {
                      km: checkin.previousKm.toLocaleString(lang),
                      minutes: checkin.previousMinutes ?? 0,
                    })
                  : t('admin.checkins.flags.travel')}
              </p>
            ))}
            {checkin.hasPhoto ? <ReportedPhoto checkinId={checkin.id} /> : null}
          </li>
        ))}
      </ol>
      {failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('admin.failed')}
        </p>
      ) : null}
      {rejecting ? (
        <>
          <label className="profile-label" htmlFor={id}>
            {t('admin.checkins.reason')}
          </label>
          <textarea
            id={id}
            className="ride-note"
            maxLength={MAX_REASON}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <p className="kin-note">{t('admin.checkins.reasonHint')}</p>
          <div className="mod-card__actions">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => setRejecting(false)}
            >
              {t('admin.checkins.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !online || reason.trim() === ''}
              aria-busy={busy}
              onClick={() => void answer(false)}
            >
              {t('admin.checkins.reject')}
            </button>
          </div>
        </>
      ) : (
        <div className="mod-card__actions">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy || !online}
            onClick={() => setRejecting(true)}
          >
            {t('admin.checkins.rejectOpen')}
          </button>
          <button
            type="button"
            className={sure ? 'btn btn-primary is-armed' : 'btn btn-primary'}
            disabled={busy || !online}
            aria-busy={busy}
            onBlur={() => setSure(false)}
            onClick={() => (sure ? void answer(true) : setSure(true))}
          >
            {sure ? t('admin.checkins.approveSure') : t('admin.checkins.approve')}
          </button>
        </div>
      )}
    </li>
  )
}
