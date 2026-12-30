import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths, questPath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import {
  answerChallenge,
  leaveChallenge,
  reportChallenge,
  type Challenge,
} from '../../lib/api/challenges'
import { useOnline } from '../../pwa/useOnline'
import { useLiveNow } from '../live/liveContext'
import { inLanguage } from '../quests/questText'
import { ReportButton } from '../report/ReportSheet'
import '../quests/Quests.css'

type Note = 'gone' | 'failed' | 'suspended' | 'age' | null

/**
 * One friend challenge (M11 task 2): the quest, the deadline, who asked, and once accepted every
 * member who accepted with how far they are, alphabetically, never by time.
 */
export function ChallengeCard({
  challenge,
  onChanged,
}: {
  challenge: Challenge
  onChanged: () => void
}) {
  const { t, i18n } = useTranslation()
  const online = useOnline()
  const toast = useToast()
  const now = useLiveNow()
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [note, setNote] = useState<Note>(null)
  const title = inLanguage(challenge.questTitle, i18n.language)
  const date = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : i18n.language, {
    day: 'numeric',
    month: 'long',
  }).format(new Date(challenge.endsAt))
  const open = challenge.open && Date.parse(challenge.endsAt) > now

  async function answer(accept: boolean) {
    setBusy(true)
    const result = await answerChallenge(challenge.id, accept)
    setBusy(false)
    if (!result.ok)
      return setNote(
        result.error === 'suspended' || result.error === 'age' ? result.error : 'failed',
      )
    // The card moves to another list once answered: the answer is said where it stays.
    if (result.value === 'none') setNote('gone')
    else toast(t(`challenges.notes.${result.value}`))
    onChanged()
  }

  async function leave() {
    if (!leaving) return setLeaving(true)
    setBusy(true)
    const result = await leaveChallenge(challenge.id)
    setBusy(false)
    if (!result.ok) return setNote('failed')
    toast(t('challenges.notes.left'))
    onChanged()
  }

  return (
    <article className="card challenge-card" aria-labelledby={`challenge-${challenge.id}`}>
      <span className="eyebrow">
        {challenge.mine
          ? t('challenges.fromYou')
          : t('challenges.from', { name: challenge.creatorName ?? t('kin.aRider') })}
      </span>
      <h3 className="h-m" id={`challenge-${challenge.id}`}>
        <Link to={questPath(challenge.questId)}>{title}</Link>
      </h3>
      <p className="challenge-card__when">
        {open ? t('challenges.endsOn', { date }) : t('challenges.endedOn', { date })}
        {challenge.bonusPoints > 0
          ? ` · ${t('challenges.bonus', { count: challenge.bonusPoints })}`
          : ''}
      </p>
      {challenge.members.length ? (
        <ul className="challenge-members">
          {challenge.members.map((member) => (
            <li key={member.riderId} className={member.me ? 'is-me' : undefined}>
              <b>{member.me ? t('challenges.you') : (member.displayName ?? t('kin.aRider'))}</b>
              <span className="quest-line__bar" aria-hidden="true">
                <span
                  style={{
                    width: `${member.completed ? 100 : Math.min(100, (member.done / Math.max(1, challenge.checkpoints)) * 100)}%`,
                  }}
                />
              </span>
              <span className="num">
                {member.completed ? (
                  <>
                    <Icon name="check" /> {t('challenges.doneInTime')}
                  </>
                ) : (
                  t('challenges.progress', { count: member.done, total: challenge.checkpoints })
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {challenge.myStatus === 'invited' && open ? (
        <>
          <p className="profile-note">{t('challenges.shareNote')}</p>
          <div className="challenge-card__actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !online}
              onClick={() => void answer(true)}
            >
              {t('challenges.accept')}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy || !online}
              onClick={() => void answer(false)}
            >
              {t('challenges.decline')}
            </button>
          </div>
        </>
      ) : null}
      {challenge.myStatus === 'accepted' && open ? (
        <div className="challenge-card__actions">
          <Link
            to={`${paths.rideNew}?destination=${encodeURIComponent(title)}`}
            className="btn btn-ghost"
          >
            <Icon name="moto" />
            {t('challenges.rideTogether')}
          </Link>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy || !online}
            onClick={() => void leave()}
          >
            {t(leaving ? 'challenges.leaveConfirm' : 'challenges.leave')}
          </button>
        </div>
      ) : null}
      {note ? (
        <p className="form-msg" role="status">
          {t(`challenges.notes.${note}`)}
        </p>
      ) : null}
      {challenge.mine ? null : (
        <ReportButton
          label={t('challenges.report')}
          send={(reason, text) => reportChallenge(challenge.id, reason, text)}
        />
      )}
    </article>
  )
}
