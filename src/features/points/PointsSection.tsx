import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import {
  HISTORY_PAGE,
  myPoints,
  pointsHistory,
  type MyPoints,
  type PointsEntry,
} from '../../lib/api/points'
import { useLongDate } from '../kin/useLongDate'
import { inLanguage } from '../quests/questText'
import { levelOf } from './levels'
import { useLastReady } from '../../lib/kept/useKept'
import './Points.css'

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; points: MyPoints; history: PointsEntry[]; more: boolean }

/**
 * Points on Progress and Awards (M10 task 3, RK-180, RK-181, RK-229; DESIGN.md): the level with a
 * gold bar to the next, the balance, this year's points and what they were for; the rules a tap
 * away. Nothing for km, speed or streaks.
 */
export function PointsSection() {
  const { t, i18n } = useTranslation()
  const when = useLongDate()
  const [asked, setState] = useState<State>({ status: 'loading' })
  const state = useLastReady('points', asked)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    let current = true
    void Promise.all([myPoints(), pointsHistory()]).then(([points, history]) => {
      if (!current) return
      setState(
        points.ok && history.ok
          ? {
              status: 'ready',
              points: points.value,
              history: history.value,
              more: history.value.length === HISTORY_PAGE,
            }
          : { status: 'error' },
      )
    })
    return () => {
      current = false
    }
  }, [])

  async function older() {
    if (state.status !== 'ready') return
    setLoadingMore(true)
    const result = await pointsHistory(state.history.at(-1)?.id)
    setLoadingMore(false)
    if (!result.ok) return
    setState({
      ...state,
      history: [...state.history, ...result.value],
      more: result.value.length === HISTORY_PAGE,
    })
  }

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('points.loading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('points.failed')}
      </p>
    )
  }

  const { points, history } = state
  const level = levelOf(points.earned)
  const lang = i18n.language
  return (
    <section className="points" aria-labelledby="points-title">
      <h2 className="h-m" id="points-title">
        {t('points.title')}
      </h2>
      <div className="card points-level">
        <span className="eyebrow">{t('points.level', { number: level.number })}</span>
        <b className="points-level__name">{t(`points.levels.${level.number}`)}</b>
        <p className="points-balance">
          <b className="num">{points.balance.toLocaleString(lang)}</b>
          <span>{t('points.balance')}</span>
        </p>
        <div
          className="points-level__bar"
          role="progressbar"
          aria-label={t('points.toNextLabel')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(level.part * 100)}
        >
          <span style={{ width: `${level.part * 100}%` }} />
        </div>
        <span className="points-level__to num">
          {level.next === null
            ? t('points.top')
            : t('points.toNext', {
                earned: points.earned.toLocaleString(lang),
                next: level.next.toLocaleString(lang),
              })}
        </span>
      </div>
      <p className="screen-note">{t('points.season', { count: points.season })}</p>
      <h3 className="eyebrow points-subtitle">{t('points.history')}</h3>
      {history.length === 0 ? (
        <p className="screen-note">{t('points.empty')}</p>
      ) : (
        <ul className="card card--flush points-history">
          {history.map((entry) => (
            <li key={entry.id} className="points-history__row">
              <span className="points-history__what">
                <b>
                  {entry.kind === 'quest' && entry.questTitle
                    ? inLanguage(entry.questTitle, lang)
                    : entry.kind === 'badge' && entry.badgeName
                      ? t('points.badgeNamed', { name: inLanguage(entry.badgeName, lang) })
                      : t(`points.kinds.${entry.kind}`)}
                </b>
                {entry.note ? <small>{entry.note}</small> : null}
                <time dateTime={entry.at}>{when(entry.at)}</time>
              </span>
              <span
                className={
                  entry.amount > 0
                    ? 'points-history__amount num'
                    : 'points-history__amount num is-minus'
                }
              >
                {entry.amount > 0 ? '+' : '−'}
                {Math.abs(entry.amount).toLocaleString(lang)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {state.more ? (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={loadingMore}
          aria-busy={loadingMore}
          onClick={() => void older()}
        >
          {t('points.older')}
        </button>
      ) : null}
      <Link className="btn btn-ghost" to={paths.pointsRules}>
        <Icon name="info" />
        {t('points.rulesLink')}
      </Link>
    </section>
  )
}
