import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../../app/paths'
import { myGoals, type Goals } from '../../lib/api/goals'
import { useLongDate } from '../kin/useLongDate'
import { rideKm } from '../recording/recordText'
import { dayKey, FIRST_YEAR, goalFor, part, ridden, spanOf, SPANS, type Span } from './rings'
import { Failed, Steps } from './Steps'
import { useRideDays } from './useRideDays'
import { YearCalendar } from './YearCalendar'
import './Progress.css'

/**
 * Progress › Riding (RK-227, RK-228, RK-245; D47): the rings against the rider's own goals, and the
 * year calendar. A past span shows what was ridden and nothing else: never that a goal was missed.
 * Only the rider sees it; it earns nothing.
 */
export function RidingSection() {
  const { t } = useTranslation()
  const [goals, setGoals] = useState<Goals | 'failed' | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    void myGoals().then((result) => {
      if (current) setGoals(result.ok ? result.value : 'failed')
    })
    return () => {
      current = false
    }
  }, [attempt])

  return (
    <section className="ridden" aria-labelledby="riding-title">
      <h2 className="h-m" id="riding-title">
        {t('goals.title')}
      </h2>
      {goals === 'failed' ? (
        <Failed onRetry={() => setAttempt((n) => n + 1)} />
      ) : goals ? (
        <Rings goals={goals} />
      ) : (
        <p className="screen-note" aria-busy="true">
          {t('rides.loading')}
        </p>
      )}
      <YearCalendar />
    </section>
  )
}

function Rings({ goals }: { goals: Goals }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const longDate = useLongDate()
  const [span, setSpan] = useState<Span>('week')
  const [back, setBack] = useState(0)
  const today = new Date()
  const { from, to } = spanOf(span, today, back)
  const years = [...new Set([from.getFullYear(), to.getFullYear()])]
  const { state, retry } = useRideDays(years)

  const goal = goalFor(span, goals, from, to)
  const some = goals.weekKm !== null || goals.weekDays !== null || goals.dayKm !== null
  // Goals are for now: a past span has none, and so has a pause.
  const aim = back > 0 || goals.paused ? { km: null, days: null } : goal
  const done = state.status === 'ready' ? ridden(state.days, from, to) : null
  const km = done ? done.metres / 1000 : 0
  const muted = back === 0 && goals.paused && some

  const name =
    back === 0
      ? t(`goals.now.${span}`)
      : span === 'year'
        ? String(from.getFullYear())
        : span === 'month'
          ? new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(from)
          : span === 'day'
            ? longDate(from.toISOString())
            : `${longDate(from.toISOString())} – ${longDate(to.toISOString())}`

  return (
    <div className="card rings-card">
      <div className="chips" role="group" aria-label={t('goals.span')}>
        {SPANS.filter((value) => value !== 'day' || goals.dayKm !== null).map((value) => (
          <button
            key={value}
            type="button"
            className="chip hit"
            aria-pressed={span === value}
            onClick={() => {
              setSpan(value)
              setBack(0)
            }}
          >
            {t(`goals.spans.${value}`)}
          </button>
        ))}
      </div>
      <Steps
        name={name}
        before={spanOf(span, today, back + 1).to.getFullYear() >= FIRST_YEAR}
        after={back > 0}
        onStep={(by) => setBack(back - by)}
      />
      {state.status === 'failed' ? (
        <Failed onRetry={retry} />
      ) : (
        <div className="rings" aria-busy={!done}>
          {aim.km !== null || aim.days !== null || muted ? (
            <svg viewBox="0 0 120 120" className="rings__art" aria-hidden="true">
              {aim.km !== null || muted ? (
                <Ring r={52} name="km" full={aim.km === null ? 0 : part(km, aim.km)} />
              ) : null}
              {aim.days !== null || (muted && span !== 'day') ? (
                <Ring
                  r={36}
                  name="days"
                  full={aim.days === null ? 0 : part(done?.days ?? 0, aim.days)}
                />
              ) : null}
            </svg>
          ) : null}
          <dl className="rings__numbers">
            <div className={aim.km === null ? '' : 'is-km'}>
              <dt>{t('goals.distance')}</dt>
              <dd className="num">
                {!done
                  ? '–'
                  : aim.km === null
                    ? t('goals.km', { km: rideKm(done.metres, lang) })
                    : t('goals.kmOf', {
                        km: rideKm(done.metres, lang),
                        goal: aim.km.toLocaleString(lang),
                      })}
              </dd>
            </div>
            {span === 'day' ? null : (
              <div className={aim.days === null ? '' : 'is-days'}>
                <dt>{t('goals.rideDays')}</dt>
                <dd className="num">
                  {!done
                    ? '–'
                    : aim.days === null
                      ? done.days
                      : t('goals.daysOf', { days: done.days, goal: aim.days })}
                </dd>
              </div>
            )}
          </dl>
        </div>
      )}
      {goals.paused && back === 0 ? (
        <p className="screen-note">
          {goals.pausedUntil && goals.pausedUntil >= dayKey(today)
            ? t('goals.pausedUntil', { day: longDate(`${goals.pausedUntil}T12:00:00`) })
            : t('goals.paused')}
        </p>
      ) : null}
      <Link className="btn btn-ghost" to={paths.goals}>
        {t(some ? 'goals.edit' : 'goals.set')}
      </Link>
    </div>
  )
}

/** One ring: a 12 px track, and as much of it filled as was ridden. Never more than full. */
function Ring({ r, name, full }: { r: number; name: 'km' | 'days'; full: number }) {
  return (
    <>
      <circle className="rings__track" cx="60" cy="60" r={r} />
      {full > 0 ? (
        <circle
          className={`rings__fill rings__fill--${name}`}
          cx="60"
          cy="60"
          r={r}
          pathLength={100}
          strokeDasharray={`${full * 100} 200`}
          transform="rotate(-90 60 60)"
        />
      ) : null}
    </>
  )
}
