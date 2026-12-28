import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../../app/paths'
import { Art } from '../../components/art/Art'
import { Icon } from '../../components/icons/Icon'
import type { IconName } from '../../components/icons/iconNames'
import { useToast } from '../../components/toast/toastContext'
import {
  joinOfficialChallenge,
  myOfficialChallenges,
  type MyOfficialChallenge,
} from '../../lib/api/officialChallenges'
import { useOnline } from '../../pwa/useOnline'
import { limitedState } from '../badges/badgeState'
import { inLanguage } from '../quests/questText'
import '../badges/Badges.css'

/** The rider's official challenges, loaded once; `reload` after joining. */
function useOfficial() {
  const [list, setList] = useState<MyOfficialChallenge[] | null>(null)
  const reload = useCallback(async () => {
    const result = await myOfficialChallenges()
    setList(result.ok ? result.value : [])
  }, [])
  useEffect(() => {
    let current = true
    void myOfficialChallenges().then((result) => {
      if (current) setList(result.ok ? result.value : [])
    })
    return () => {
      current = false
    }
  }, [])
  return { list, reload }
}

/**
 * Official and monthly challenges on Quest › Challenges (M11 task 3, RK-186): the goal, its days,
 * what it pays, Join on its days, and the rider's own progress only. Nothing when there are none.
 */
export function OfficialChallenges() {
  const { t } = useTranslation()
  const { list, reload } = useOfficial()
  if (!list || list.length === 0) return null
  return (
    <section className="challenge-group" aria-labelledby="ch-official">
      <h2 className="h-m" id="ch-official">
        {t('official.title')}
      </h2>
      {list.map((challenge) => (
        <OfficialCard key={challenge.id} challenge={challenge} onJoined={() => void reload()} />
      ))}
    </section>
  )
}

function OfficialCard({
  challenge,
  onJoined,
}: {
  challenge: MyOfficialChallenge
  onJoined: () => void
}) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<'none' | 'failed' | null>(null)
  const lang = i18n.language
  const locale = lang === 'en' ? 'en-GB' : lang
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' })
  const range = day.formatRange(
    new Date(`${challenge.startsOn}T00:00:00Z`),
    new Date(`${challenge.endsOn}T00:00:00Z`),
  )
  const state = limitedState(challenge)
  const part = Math.min(1, challenge.progress / challenge.goalValue)

  async function join() {
    setBusy(true)
    const result = await joinOfficialChallenge(challenge.id)
    setBusy(false)
    if (!result.ok) return setNote('failed')
    if (result.value === 'none') return setNote('none')
    toast(
      t('official.joined', {
        date: day.format(new Date(`${challenge.startsOn}T00:00:00Z`)),
      }),
    )
    onJoined()
  }

  return (
    <article
      className="card card--flush official-card"
      aria-labelledby={`official-${challenge.id}`}
    >
      <Art name="trophy" />
      <div className="challenge-card">
        <span className="eyebrow">
          {challenge.hostName ? t('official.host', { name: challenge.hostName }) : range}
        </span>
        <h3 className="h-m" id={`official-${challenge.id}`}>
          {inLanguage(challenge.title, lang)}
        </h3>
        {challenge.hostName ? <p className="challenge-card__when">{range}</p> : null}
        <p>{inLanguage(challenge.summary, lang)}</p>
        <p className="challenge-card__when">
          {t(`official.goals.${challenge.goal}`, {
            count: challenge.goalValue,
            theme: inLanguage(challenge.themeName, lang),
          })}
          {challenge.points > 0 ? ` · ${t('badges.points', { count: challenge.points })}` : ''}
        </p>
        {challenge.goal === 'km' ? <p className="profile-note">{t('official.kmNote')}</p> : null}
        {challenge.badge ? (
          <p className="official-badge">
            <span className={`medal is-${challenge.badge.tone}`} aria-hidden="true">
              <Icon name={challenge.badge.icon as IconName} />
            </span>
            {t('points.badgeNamed', { name: inLanguage(challenge.badge.name, lang) })}
          </p>
        ) : null}
        {challenge.completedAt ? (
          <p className="quest-progress is-done">
            <Icon name="check" />
            {t('official.done')}
          </p>
        ) : state === 'soon' ? (
          <p className="challenge-card__when">
            {t('badges.soon', { date: day.format(new Date(`${challenge.startsOn}T00:00:00Z`)) })}
          </p>
        ) : state === 'over' ? (
          <p className="challenge-card__when">{t('badges.over')}</p>
        ) : (
          <>
            <div
              className="official-bar"
              role="progressbar"
              aria-label={t('badges.progressLabel')}
              aria-valuemin={0}
              aria-valuemax={challenge.goalValue}
              aria-valuenow={challenge.progress}
            >
              <span style={{ width: `${part * 100}%` }} />
            </div>
            <p className="challenge-card__when num">
              {t(challenge.goal === 'km' ? 'badges.progressKm' : 'badges.progress', {
                count: challenge.progress,
                total: challenge.goalValue,
              })}
            </p>
            {challenge.joined ? null : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !online}
                onClick={() => void join()}
              >
                {t('official.join')}
              </button>
            )}
          </>
        )}
        {note ? (
          <p className="form-msg" role="status">
            {t(note === 'none' ? 'official.none' : 'challenges.notes.failed')}
          </p>
        ) : null}
      </div>
    </article>
  )
}

/** On the Ride tab: the open challenges the rider joined, with how far; nothing otherwise. */
export function OfficialOnRide() {
  const { t, i18n } = useTranslation()
  const { list } = useOfficial()
  const mine = (list ?? []).filter((c) => c.joined && !c.completedAt && limitedState(c) === 'open')
  if (mine.length === 0) return null
  return (
    <section className="ride-section" aria-labelledby="ride-official">
      <h2 className="h-m" id="ride-official">
        {t('official.ride.title')}
      </h2>
      <ul className="card card--flush row-list official-ride">
        {mine.map((challenge) => (
          <li key={challenge.id}>
            <span>{inLanguage(challenge.title, i18n.language)}</span>
            <span className="num">
              {t(challenge.goal === 'km' ? 'badges.progressKm' : 'badges.progress', {
                count: challenge.progress,
                total: challenge.goalValue,
              })}
            </span>
          </li>
        ))}
      </ul>
      <Link to={paths.questChallenges} className="btn btn-ghost">
        {t('official.ride.open')}
      </Link>
    </section>
  )
}
