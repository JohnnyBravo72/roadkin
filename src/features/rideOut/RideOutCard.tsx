import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import type { RideOut } from '../../lib/api/rideOuts'
import { rideBack, rideWhen } from './rideText'
import './RideOut.css'

interface RideOutCardProps {
  ride: RideOut
  /**
   * The posting form's preview: the ride as riders see it before they join, so without the
   * meeting place, and with the note.
   */
  preview?: boolean
  /** "Today" and "Tomorrow" are counted from here (tests). */
  now?: Date
}

/** One ride-out: when, where to, the meeting place (for its riders), pace, bike and places. */
export function RideOutCard({ ride, preview = false, now }: RideOutCardProps) {
  const { t, i18n } = useTranslation()
  const back = rideBack(ride, t, i18n.language, now)
  const meeting = !preview && ride.meetingName ? ride.meetingName : t('rideOut.card.meetingHidden')
  const role = ride.cancelled ? 'cancelled' : preview ? null : ride.myRole
  const filled = Math.min(100, Math.round((ride.riderCount / Math.max(1, ride.maxRiders)) * 100))
  const leader = [ride.leaderName, ride.leaderBike].filter(Boolean).join(' · ')

  return (
    <article className={preview ? 'card ride-card ride-card--preview' : 'card ride-card'}>
      <div className="ride-card__top">
        <span className="ride-card__when">{rideWhen(ride.departsAt, t, i18n.language, now)}</span>
        {ride.kind === 'long' ? <span className="ride-tag">{t('rideOut.card.long')}</span> : null}
        {role && role !== 'declined' && role !== 'left' ? (
          <span className={`ride-role ride-role--${role}`}>
            {t(`rideOut.card.roles.${role}` as ParseKeys)}
          </span>
        ) : null}
      </div>
      <div>
        <span className="eyebrow">{t('rideOut.card.ridingTo')}</span>
        <h3 className="ride-card__dest">{ride.destination || t('rideOut.card.noDestination')}</h3>
      </div>
      <ul className="ride-card__meta">
        <li>
          <Icon name="pin" />
          <span>{meeting}</span>
        </li>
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
        {leader ? (
          <li>
            <Icon name="helmet" />
            <span>{leader}</span>
          </li>
        ) : null}
      </ul>
      {ride.learnersWelcome ? (
        <span className="ride-tag ride-tag--learners">{t('rideOut.card.learners')}</span>
      ) : null}
      {preview && ride.note ? <p className="ride-card__note">{ride.note}</p> : null}
      <div className="ride-spots">
        <span className="ride-spots__bar" aria-hidden="true">
          <span style={{ width: `${filled}%` }} />
        </span>
        <span>{t('rideOut.card.riders', { count: ride.maxRiders, joined: ride.riderCount })}</span>
      </div>
    </article>
  )
}
