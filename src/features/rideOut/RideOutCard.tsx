import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Icon } from '../../components/icons/Icon'
import type { RideOut } from '../../lib/api/rideOuts'
import { rideBack, rideWhen } from './rideText'
import { planChangedForMe } from './rideTimes'
import './RideOut.css'

interface RideOutCardProps {
  ride: RideOut
  /**
   * The posting form's preview: the ride as riders see it before they join, so with the town it
   * starts in or near and not the meeting place, and with the note.
   */
  preview?: boolean
  /** The ride's own page: the destination is the page's heading, and the note is shown. */
  page?: boolean
  /** In a list: the whole card opens this address (the ride's page). */
  to?: string
  /** "Today" and "Tomorrow" are counted from here (tests). */
  now?: Date
}

/**
 * One ride-out: when, where to, the meeting place (for its riders; the town it starts in or near
 * for everyone else, D73), how far (in the feed, from
 * the ride's approximate area), pace, leader and bike (as their privacy allows) and places.
 */
export function RideOutCard({ ride, preview = false, page = false, to, now }: RideOutCardProps) {
  const { t, i18n } = useTranslation()
  const back = rideBack(ride, t, i18n.language, now)
  const start = ride.startTown
    ? t(ride.startTownNear ? 'rideOut.card.startsNear' : 'rideOut.card.startsIn', {
        town: ride.startTown,
      })
    : t('rideOut.card.meetingHidden')
  const meeting = !preview && ride.meetingName ? ride.meetingName : start
  const role = ride.cancelled ? 'cancelled' : preview ? null : ride.myRole
  const filled = Math.min(100, Math.round((ride.riderCount / Math.max(1, ride.maxRiders)) * 100))
  const leader = [ride.leaderName ?? t('rideOut.card.aRider'), ride.leaderBike]
    .filter(Boolean)
    .join(' · ')
  const destination = ride.destination || t('rideOut.card.noDestination')
  const classes = ['card', 'ride-card', preview && 'ride-card--preview', to && 'ride-card--link']

  return (
    <article className={classes.filter(Boolean).join(' ')}>
      <div className="ride-card__top">
        <span className="ride-card__when">{rideWhen(ride.departsAt, t, i18n.language, now)}</span>
        {ride.kind === 'long' ? <span className="ride-tag">{t('rideOut.card.long')}</span> : null}
        {!preview && ride.leaderIsKin ? (
          <span className="ride-tag ride-tag--friend">{t('rideOut.card.friend')}</span>
        ) : null}
        {role && role !== 'declined' && role !== 'left' ? (
          <span className={`ride-role ride-role--${role}`}>
            {t(`rideOut.card.roles.${role}` as ParseKeys)}
          </span>
        ) : null}
        {!preview && planChangedForMe(ride) ? (
          <span className="ride-role ride-role--changed">{t('rideOut.plan.changed')}</span>
        ) : null}
      </div>
      <div>
        <span className="eyebrow">{t('rideOut.card.ridingTo')}</span>
        {page ? (
          <h1 className="ride-card__dest">{destination}</h1>
        ) : (
          <h3 className="ride-card__dest">
            {to ? (
              <Link to={to} className="ride-card__link">
                {destination}
              </Link>
            ) : (
              destination
            )}
          </h3>
        )}
      </div>
      <ul className="ride-card__meta">
        <li>
          <Icon name="pin" />
          <span>{meeting}</span>
        </li>
        {ride.distanceKm !== null ? (
          <li>
            <Icon name="locate" />
            <span>
              {ride.distanceKm < 1
                ? t('rideOut.card.awayUnder1')
                : t('rideOut.card.away', { count: ride.distanceKm })}
            </span>
          </li>
        ) : null}
        {back ? (
          <li>
            <Icon name="clock" />
            <span>{back}</span>
          </li>
        ) : null}
        <li>
          <Icon name="route" />
          <span>{t(`rideOut.pace.${ride.pace}`)}</span>
        </li>
        <li>
          <Icon name="helmet" />
          <span>{leader}</span>
        </li>
      </ul>
      {ride.learnersWelcome ? (
        <span className="ride-tag ride-tag--learners">{t('rideOut.card.learners')}</span>
      ) : null}
      {(preview || page) && ride.note ? <p className="ride-card__note">{ride.note}</p> : null}
      <div className="ride-spots">
        <span className="ride-spots__bar" aria-hidden="true">
          <span style={{ width: `${filled}%` }} />
        </span>
        <span>{t('rideOut.card.riders', { count: ride.maxRiders, joined: ride.riderCount })}</span>
      </div>
    </article>
  )
}
