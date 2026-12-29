import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { recordedRidePath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import type { RideDay } from '../../lib/api/goals'
import { bikeLabel } from '../../lib/api/garage'
import { ridesById, type RecordedRide } from '../../lib/api/rideHistory'
import { rideKm } from '../recording/recordText'
import { rideDay } from '../rideOut/rideText'
import { FIRST_YEAR, monthDays, shade } from './rings'
import { Failed, Steps } from './Steps'
import { useRideDays } from './useRideDays'

const SHADES = [1, 2, 3, 4] as const

/**
 * The year calendar (RK-228): twelve small months, a square per day, darker to brighter by km. A
 * square is too small for a finger, so a tap opens its month: the days ridden, with their rides.
 */
export function YearCalendar() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const sheet = useSheet()
  const thisYear = new Date().getFullYear()
  const [year, setYear] = useState(thisYear)
  const { state, retry } = useRideDays([year])
  const days = state.status === 'ready' ? state.days : []
  const byDay = new Map(days.map((ride) => [ride.day, ride]))

  return (
    <div className="card year">
      <h3 className="eyebrow">{t('goals.calendar')}</h3>
      <Steps
        name={String(year)}
        before={year > FIRST_YEAR}
        after={year < thisYear}
        onStep={(by) => setYear(year + by)}
      />
      {state.status === 'failed' ? (
        <Failed onRetry={retry} />
      ) : (
        <>
          <div className="year__months" aria-busy={state.status === 'loading'}>
            {Array.from({ length: 12 }, (_, month) => {
              const { before, days: all } = monthDays(year, month)
              const ridden = all.flatMap((day) => byDay.get(day) ?? [])
              const at = new Date(year, month, 1)
              const name = new Intl.DateTimeFormat(lang, { month: 'long' }).format(at)
              const km = rideKm(
                ridden.reduce((total, ride) => total + ride.metres, 0),
                lang,
              )
              const label = `${name} ${year}: ${t('goals.km', { km })}, ${t('goals.daysRidden', { count: ridden.length })}`
              return (
                <button
                  key={month}
                  type="button"
                  className="year__month"
                  aria-label={label}
                  disabled={ridden.length === 0}
                  onClick={() =>
                    sheet.open(<MonthSheet title={`${name} ${year}`} days={ridden} />, { label })
                  }
                >
                  <b aria-hidden="true">
                    {new Intl.DateTimeFormat(lang, { month: 'short' }).format(at)}
                  </b>
                  <span className="year__days">
                    {all.map((day, index) => (
                      <i
                        key={day}
                        data-km={shade(byDay.get(day)?.metres ?? 0)}
                        style={index === 0 ? { gridColumnStart: before + 1 } : undefined}
                      />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
          <p className="year__key" aria-hidden="true">
            {t('goals.less')}
            {SHADES.map((step) => (
              <i key={step} data-km={step} />
            ))}
            {t('goals.more')}
          </p>
        </>
      )}
    </div>
  )
}

/** A month's days with rides, newest first: each day's km, and its rides. No times, no speeds. */
function MonthSheet({ title, days }: { title: string; days: RideDay[] }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const [rides, setRides] = useState<Map<string, RecordedRide> | null>(null)
  const ids = days.flatMap((day) => day.rides).join()
  useEffect(() => {
    let current = true
    void ridesById(ids.split(',')).then((result) => {
      if (current && result.ok) setRides(new Map(result.value.map((ride) => [ride.id, ride])))
    })
    return () => {
      current = false
    }
  }, [ids])

  return (
    <div className="wrap month-sheet">
      <h2 className="h-m">{title}</h2>
      {[...days].reverse().map((day) => (
        <section key={day.day}>
          <h3>
            <span>{rideDay(`${day.day}T12:00:00`, t, lang)}</span>
            <b className="num">{t('goals.km', { km: rideKm(day.metres, lang) })}</b>
          </h3>
          <ul className="card card--flush row-list">
            {day.rides.map((id) => {
              const ride = rides?.get(id)
              return (
                <li key={id}>
                  <Link replace to={recordedRidePath(id)} className="row-link">
                    <span className="row-link__label">
                      {ride?.bike ? bikeLabel(ride.bike) : t('rides.ride')}
                    </span>
                    <span className="row-link__value num">
                      {ride ? t('goals.km', { km: rideKm(ride.distanceM, lang) }) : ''}
                    </span>
                    <Icon name="next" className="row-link__chevron" />
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
