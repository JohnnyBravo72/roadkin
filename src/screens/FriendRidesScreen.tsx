import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { friendRidesPath, paths, riderPath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { InfoRow, RowList } from '../components/screen/RowLink'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { RouteMap } from '../features/map/RouteMap'
import { rideKm } from '../features/recording/recordText'
import { rideDay } from '../features/rideOut/rideText'
import { riderProfile } from '../lib/api/kinRequests'
import { friendRide, friendRides, RIDES_A_PAGE } from '../lib/api/rideHistory'
import '../features/recording/Recording.css'

type Listed = Extract<Awaited<ReturnType<typeof friendRides>>, { ok: true }>['value']
type One = Extract<Awaited<ReturnType<typeof friendRide>>, { ok: true }>['value']

/** The friend's day as the phone says it: noon, so no time zone moves it. */
const noon = (day: string) => `${day}T12:00:00`

/**
 * Friends › a friend › Rides (RK-208): what their Privacy › My rides shows, newest first. The day, km
 * and bike only: with a time the km would give the average speed (D50).
 */
export function FriendRidesScreen() {
  const { riderId = '' } = useParams()
  return (
    <Frame riderId={riderId} fallback={riderPath(riderId)}>
      <List key={riderId} riderId={riderId} />
    </Frame>
  )
}

/** One of them, with its route while it is kept, usually without its ends (RK-207). */
export function FriendRideScreen() {
  const { riderId = '', rideId = '' } = useParams()
  return (
    <Frame riderId={riderId} fallback={friendRidesPath(riderId)}>
      <Ride key={rideId} id={rideId} />
    </Frame>
  )
}

function Frame({
  riderId,
  fallback,
  children,
}: {
  riderId: string
  fallback: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  const { status } = useAuth()
  const [name, setName] = useState<string | null>(null)
  const signedIn = status === 'signedIn'
  useEffect(() => {
    if (!signedIn) return
    let current = true
    void riderProfile(riderId).then((result) => {
      if (current) setName(result.ok ? (result.value?.displayName ?? null) : null)
    })
    return () => {
      current = false
    }
  }, [riderId, signedIn])
  return (
    <SubScreen
      title={t('rides.friend.title')}
      eyebrow={name ?? t('kin.title')}
      fallback={signedIn ? fallback : paths.kin}
    >
      {signedIn ? (
        children
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('kin.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}

function List({ riderId }: { riderId: string }) {
  const { t, i18n } = useTranslation()
  const [rides, setRides] = useState<Listed | null>(null)
  const [more, setMore] = useState(false)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')

  function take(result: Awaited<ReturnType<typeof friendRides>>) {
    setState(result.ok ? 'ready' : 'failed')
    if (!result.ok) return
    setRides((last) => [...(last ?? []), ...result.value])
    setMore(result.value.length === RIDES_A_PAGE)
  }
  useEffect(() => {
    let current = true
    void friendRides(riderId).then((result) => {
      if (current) take(result)
    })
    return () => {
      current = false
    }
  }, [riderId])

  function load() {
    setState('loading')
    void friendRides(riderId, rides?.length ?? 0).then(take)
  }

  return (
    <>
      {rides?.length === 0 ? <p className="screen-note">{t('rides.friend.none')}</p> : null}
      {rides?.length ? (
        <ul className="ride-list">
          {rides.map((ride) => (
            <li key={ride.id}>
              <Link to={friendRidesPath(riderId, ride.id)} className="card ride-row">
                <span>
                  <small>{rideDay(noon(ride.day), t, i18n.language)}</small>
                  <b className="num">{rideKm(ride.distanceM, i18n.language)} km</b>
                  {ride.bike ? <small>{ride.bike}</small> : null}
                </span>
                <Icon name="next" />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {state === 'loading' ? (
        <p className="screen-note" aria-busy="true">
          {t('rides.loading')}
        </p>
      ) : null}
      {state === 'failed' ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('rides.failed')}
        </p>
      ) : null}
      {state === 'failed' || (state === 'ready' && more) ? (
        <button type="button" className="btn btn-ghost" onClick={load}>
          {t(state === 'failed' ? 'rides.retry' : 'rides.more')}
        </button>
      ) : null}
    </>
  )
}

function Ride({ id }: { id: string }) {
  const { t, i18n } = useTranslation()
  const [ride, setRide] = useState<One | 'loading' | 'failed'>('loading')
  useEffect(() => {
    let current = true
    void friendRide(id).then((result) => {
      if (current) setRide(result.ok ? result.value : 'failed')
    })
    return () => {
      current = false
    }
  }, [id])

  if (ride === null || typeof ride === 'string') {
    return (
      <p className="screen-note" aria-busy={ride === 'loading'}>
        {t(
          ride === 'loading'
            ? 'rides.loading'
            : ride === 'failed'
              ? 'rides.failed'
              : 'rides.friend.gone',
        )}
      </p>
    )
  }
  return (
    <>
      <p className="record__km">
        <b className="num">{rideKm(ride.distanceM, i18n.language)}</b> <span>km</span>
      </p>
      {ride.track.length ? (
        <div>
          <RouteMap
            line={ride.track.flat()}
            pieces={ride.track}
            label={t('rides.friend.mapLabel')}
          />
          <p className="screen-note ride-map__note">{t('rides.friend.mapNote')}</p>
        </div>
      ) : (
        <p className="screen-note">{t('rides.friend.noMap')}</p>
      )}
      <RowList>
        <InfoRow label={t('rides.friend.day')}>{rideDay(noon(ride.day), t, i18n.language)}</InfoRow>
        {ride.bike ? <InfoRow label={t('rides.bike')}>{ride.bike}</InfoRow> : null}
      </RowList>
    </>
  )
}
