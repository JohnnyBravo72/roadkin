import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { rideMeetingPath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import type { RideOut } from '../../lib/api/rideOuts'
import { useLiveNow } from '../live/liveContext'
import { directionsHere } from './directions'
import { canMoveMeeting } from './rideTimes'
import './RideOut.css'

/**
 * The meeting point for the leader and the riders who joined (RK-100, RK-102): its name, the pin's
 * coordinates and Directions, which opens the phone's maps app. The leader can move it until
 * 12 hours after departure, also once the ride has left (riders separated on the way).
 */
export function RideMeeting({ ride }: { ride: RideOut }) {
  const { t } = useTranslation()
  // Whether the point can still be moved, counted from when the page opened or was last read
  // again.
  const now = useLiveNow()
  if (!ride.meetingPoint) return null

  const name = ride.meetingName ?? ''
  const movable = ride.myRole === 'leader' && canMoveMeeting(ride, now)
  const directions = directionsHere(ride.meetingPoint, name)
  // A web link opens beside the app; a geo: link hands over to the maps app, and a new tab for
  // it would stay behind empty.
  const beside = directions.startsWith('https:')
    ? { target: '_blank', rel: 'noopener noreferrer' }
    : {}

  return (
    <section className="card ride-meeting" aria-labelledby="ride-meeting-title">
      <span className="eyebrow" id="ride-meeting-title">
        {t('rideOut.meeting.title')}
      </span>
      <p className="ride-meeting__place">
        <Icon name="pin" />
        <span>
          <b>{name}</b>
          <small className="num">
            {ride.meetingPoint[1].toFixed(5)}, {ride.meetingPoint[0].toFixed(5)}
          </small>
        </span>
      </p>
      <div className="ride-meeting__actions">
        <a className="btn btn-ghost" href={directions} {...beside}>
          <Icon name="route" />
          {t('rideOut.meeting.directions')}
        </a>
        {movable ? (
          <Link className="btn btn-ghost" to={rideMeetingPath(ride.id)}>
            <Icon name="pin" />
            {t('rideOut.meeting.move')}
          </Link>
        ) : null}
      </div>
      <p className="screen-note">{t('rideOut.meeting.directionsNote')}</p>
    </section>
  )
}
