import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { rideOutPath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useLiveNow } from '../live/liveContext'
import { useMapPicker } from '../map/useMapPicker'
import { RideOutCard } from './RideOutCard'
import { useRideFeed } from './useRideFeed'
import './RideOut.css'

/**
 * Ride-outs near you (RK-146, D68): friends' rides first, then rides within 50 km, by departure,
 * each "≈ N km away" from its approximate area. The rider chooses where from: their location,
 * or an area on the map (kept on this phone), both rounded to about 1 km.
 */
export function NearbyRideOuts({ riderId }: { riderId: string }) {
  const { t } = useTranslation()
  const feed = useRideFeed(riderId)
  const pickPoint = useMapPicker()
  const now = new Date(useLiveNow())
  const { where } = feed

  const pickArea = () =>
    pickPoint({
      title: t('rideOut.near.pickTitle'),
      initial: where.status === 'set' ? [where.at.lng, where.at.lat] : null,
      onPick: feed.pickArea,
    })

  return (
    <section className="ride-section" aria-labelledby="ride-near">
      <h2 className="h-m" id="ride-near">
        {t('rideOut.near.title')}
      </h2>

      {where.status === 'set' ? (
        <div className="ride-near-where">
          <p className="screen-note">
            {where.source === 'phone' ? t('rideOut.near.fromPhone') : t('rideOut.near.fromArea')}
          </p>
          <button type="button" className="btn btn-ghost ride-inline-btn" onClick={pickArea}>
            {t('rideOut.near.changeArea')}
          </button>
          {where.source === 'area' ? (
            <button type="button" className="btn btn-ghost ride-inline-btn" onClick={feed.locateMe}>
              {t('rideOut.near.useLocation')}
            </button>
          ) : null}
        </div>
      ) : where.status === 'locating' ? (
        <p className="screen-note" aria-busy="true">
          {t('rideOut.near.locating')}
        </p>
      ) : (
        <div className="card ride-near-ask">
          <p>{t('rideOut.near.ask')}</p>
          <button type="button" className="btn btn-primary" onClick={feed.locateMe}>
            <Icon name="locate" />
            {t('rideOut.near.useLocation')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={pickArea}>
            <Icon name="pin" />
            {t('rideOut.near.pickArea')}
          </button>
        </div>
      )}

      {feed.problem ? (
        <p className="screen-note" role="status">
          {t(feed.problem === 'denied' ? 'rideOut.near.denied' : 'rideOut.near.failed')}
        </p>
      ) : null}

      {where.status !== 'set' ? null : feed.rides.status === 'loading' ? (
        <p className="screen-note" aria-busy="true">
          {t('rideOut.near.loading')}
        </p>
      ) : feed.rides.status === 'error' ? (
        <>
          <p className="form-msg" role="alert">
            <Icon name="alert" />
            {t(`rideOut.errors.${feed.rides.error}` as ParseKeys)}
          </p>
          <button type="button" className="btn btn-ghost" onClick={feed.reload}>
            {t('rideOut.retry')}
          </button>
        </>
      ) : feed.rides.value.length === 0 ? (
        <p className="screen-note">{t('rideOut.near.none')}</p>
      ) : (
        <ul className="ride-list">
          {feed.rides.value.map((ride) => (
            <li key={ride.id}>
              <RideOutCard ride={ride} to={rideOutPath(ride.id)} now={now} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
