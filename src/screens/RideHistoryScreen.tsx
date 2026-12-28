import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths, recordedRidePath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { howLong, rideKm } from '../features/recording/recordText'
import { rideWhen } from '../features/rideOut/rideText'
import { bikeLabel } from '../lib/api/garage'
import { myRides, RIDES_A_PAGE, type RecordedRide } from '../lib/api/rideHistory'
import '../features/recording/Recording.css'

/** Ride › Your rides (RK-109, RK-110): the rider's recorded rides, newest first. Only they see it. */
export function RideHistoryScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()
  return (
    <SubScreen title={t('rides.title')} intro={t('rides.intro')} fallback={paths.ride}>
      {status === 'signedIn' ? (
        <History />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('rides.signIn')} />
      ) : null}
    </SubScreen>
  )
}

function History() {
  const { t } = useTranslation()
  const [rides, setRides] = useState<RecordedRide[] | null>(null)
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)

  function take(result: Awaited<ReturnType<typeof myRides>>) {
    setBusy(false)
    setFailed(!result.ok)
    if (!result.ok) return
    setRides((last) => [...(last ?? []), ...result.value])
    setMore(result.value.length === RIDES_A_PAGE)
  }
  useEffect(() => {
    let current = true
    void myRides().then((result) => {
      if (current) take(result)
    })
    return () => {
      current = false
    }
  }, [])

  function load() {
    setBusy(true)
    void myRides(rides?.at(-1)?.startedAt).then(take)
  }

  return (
    <>
      {rides?.length === 0 ? <p className="screen-note">{t('rides.none')}</p> : null}
      {rides?.length ? (
        <ul className="ride-list">
          {rides.map((ride) => (
            <li key={ride.id}>
              <RideRow ride={ride} />
            </li>
          ))}
        </ul>
      ) : null}
      {busy ? (
        <p className="screen-note" aria-busy="true">
          {t('rides.loading')}
        </p>
      ) : null}
      {failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('rides.failed')}
        </p>
      ) : null}
      {!busy && (more || failed) ? (
        <button type="button" className="btn btn-ghost" onClick={load}>
          {t(failed ? 'rides.retry' : 'rides.more')}
        </button>
      ) : null}
    </>
  )
}

function RideRow({ ride }: { ride: RecordedRide }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const about = [
    howLong(ride.movingS * 1000, t),
    ride.bike ? bikeLabel(ride.bike) : '',
    ride.unrecordedS >= 60
      ? t('record.gapsTitle', { time: howLong(ride.unrecordedS * 1000, t) })
      : '',
    ride.endedBy === 'rider' ? '' : t('rides.byItself'),
  ].filter(Boolean)
  return (
    <Link to={recordedRidePath(ride.id)} className="card ride-row">
      <span>
        <small>{rideWhen(ride.startedAt, t, lang)}</small>
        <b className="num">{rideKm(ride.distanceM, lang)} km</b>
        <small>{about.join(' · ')}</small>
      </span>
      <Icon name="next" />
    </Link>
  )
}
