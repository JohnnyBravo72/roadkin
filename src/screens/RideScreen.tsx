import type { ParseKeys } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { paths, rideNewPath, rideOutPath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SoonCard } from '../components/screen/SoonCard'
import { TabScreen } from '../components/screen/TabScreen'
import { OfficialOnRide } from '../features/challenges/OfficialChallenges'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { useLiveNow } from '../features/live/liveContext'
import { MyKm } from '../features/recording/MyKm'
import { useRecordOpen } from '../features/recording/useRecordOpen'
import { NearbyRideOuts } from '../features/rideOut/NearbyRideOuts'
import { RideOutCard } from '../features/rideOut/RideOutCard'
import { rideDay } from '../features/rideOut/rideText'
import { RandomRoute } from '../features/routes/RandomRoute'
import { StartRide } from '../features/riding/StartRide'
import { splitRideOuts, useMyRideOuts } from '../features/rideOut/useRideOuts'
import type { RideKind } from '../lib/api/rideOuts'
import '../features/rideOut/RideOut.css'
import '../features/routes/Routes.css'

/**
 * Ride tab (the centre button): Plan a ride (M5: short or long), Start ride and riding mode (M6 task
 * 4), the route library and Random (M12 task 4), the rider's ride-outs and "Ride again", Ride-outs
 * near you (M5 task 3); recording and progress (M8) as "Soon" cards until each ships.
 */
export function RideScreen() {
  const { t } = useTranslation()
  const { status, user } = useAuth()
  const recordOpen = useRecordOpen(user?.id ?? null)

  return (
    <TabScreen title={t('screens.ride.title')} intro={t('screens.ride.intro')}>
      <PlanRide />
      {status === 'signedIn' ? <StartRide recordOpen={recordOpen} /> : null}
      {/* Under Start ride, the screen's one big action (DESIGN.md, Ride). */}
      <RouteLibraryLink />
      <RandomRoute signedIn={status === 'signedIn'} />
      {status === 'signedIn' && user ? <MyRideOuts riderId={user.id} /> : null}
      {status === 'signedIn' ? <OfficialOnRide /> : null}
      {status === 'signedIn' && user ? (
        <NearbyRideOuts riderId={user.id} />
      ) : status === 'signedOut' ? (
        <NearSignIn />
      ) : null}
      {/* Until it is open to this rider (D93): Start ride then offers it. */}
      {recordOpen ? null : (
        <SoonCard
          icon="locate"
          title={t('screens.ride.record')}
          text={t('screens.ride.recordText')}
        />
      )}
      {recordOpen ? (
        <MyKm />
      ) : (
        <SoonCard
          icon="flag"
          title={t('screens.ride.progress')}
          text={t('screens.ride.progressText')}
        />
      )}
    </TabScreen>
  )
}

/** Plan a ride: the kind first (Short is chosen), then the button that opens the form. */
function PlanRide() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [kind, setKind] = useState<RideKind>('short')
  return (
    <section className="ride-plan" aria-label={t('screens.ride.plan')}>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => void navigate(rideNewPath({ kind }))}
      >
        <Icon name="plus" />
        {t('screens.ride.plan')}
      </button>
      <div className="chips" role="group" aria-label={t('rideOut.hub.kind')}>
        {(['short', 'long'] as const).map((value) => (
          <button
            key={value}
            type="button"
            className="chip hit"
            aria-pressed={kind === value}
            onClick={() => setKind(value)}
          >
            {t(`rideOut.hub.${value}`)}
          </button>
        ))}
      </div>
    </section>
  )
}

/** The route library (M12 task 4): roads picked by RoadKin, for any day. */
function RouteLibraryLink() {
  const { t } = useTranslation()
  return (
    <Link to={paths.routes} className="card route-library-link">
      <Icon name="route" />
      <span>
        <b>{t('routes.title')}</b>
        <small>{t('routes.rideHint')}</small>
      </span>
      <Icon name="next" />
    </Link>
  )
}

/** The rider's ride-outs to come, then "Ride again" (RK-135). */
function MyRideOuts({ riderId }: { riderId: string }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { state, reload } = useMyRideOuts(riderId)
  const now = new Date(useLiveNow())

  if (state.status === 'loading') {
    return (
      <section className="ride-section" aria-labelledby="ride-mine">
        <h2 className="h-m" id="ride-mine">
          {t('rideOut.hub.mine')}
        </h2>
        <p className="screen-note" aria-busy="true">
          {t('rideOut.hub.loading')}
        </p>
      </section>
    )
  }
  if (state.status === 'error') {
    return (
      <section className="ride-section" aria-labelledby="ride-mine">
        <h2 className="h-m" id="ride-mine">
          {t('rideOut.hub.mine')}
        </h2>
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`rideOut.errors.${state.error}` as ParseKeys)}
        </p>
        <button type="button" className="btn btn-ghost" onClick={reload}>
          {t('rideOut.retry')}
        </button>
      </section>
    )
  }

  const { upcoming, again } = splitRideOuts(state.value, now)
  return (
    <>
      <section className="ride-section" aria-labelledby="ride-mine">
        <h2 className="h-m" id="ride-mine">
          {t('rideOut.hub.mine')}
        </h2>
        {upcoming.length ? (
          <ul className="ride-list">
            {upcoming.map((ride) => (
              <li key={ride.id}>
                <RideOutCard ride={ride} to={rideOutPath(ride.id)} now={now} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="screen-note">{t('rideOut.hub.none')}</p>
        )}
      </section>
      {again.length ? (
        <section className="ride-section" aria-labelledby="ride-again">
          <h2 className="h-m" id="ride-again">
            {t('rideOut.hub.again')}
          </h2>
          <ul className="ride-list">
            {again.map((ride) => (
              <li key={ride.id} className="card ride-again">
                <span className="ride-again__text">
                  <b>{ride.destination}</b>
                  <small>
                    {t('rideOut.hub.lastTime', {
                      day: rideDay(ride.departsAt, t, i18n.language, now),
                    })}
                  </small>
                </span>
                <button
                  type="button"
                  className="btn btn-ghost ride-inline-btn"
                  aria-label={t('rideOut.hub.againLabel', { destination: ride.destination })}
                  onClick={() => void navigate(rideNewPath({ again: ride.id }))}
                >
                  {t('rideOut.hub.againButton')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}

/** Ride-outs near you for a guest: the feed needs an account. */
function NearSignIn() {
  const { t } = useTranslation()
  return (
    <section className="ride-section" aria-labelledby="ride-near">
      <h2 className="h-m" id="ride-near">
        {t('rideOut.near.title')}
      </h2>
      <SignInFirst text={t('rideOut.near.signIn')} />
    </section>
  )
}
