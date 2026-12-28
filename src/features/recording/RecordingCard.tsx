import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { rideKm } from './recordText'
import { useRecording } from './recordingContext'

/** On the Ride tab, in place of Start ride: the ride that is open, a tap from its screen. */
export function RecordingCard() {
  const { t, i18n } = useTranslation()
  const { recording } = useRecording()
  if (!recording) return null
  return (
    <Link to={paths.record} className="card route-library-link recording-card">
      <Icon name="locate" />
      <span>
        <b>{t(recording.endedAt === null ? 'record.card.on' : 'record.card.stopped')}</b>
        <small className="num">{rideKm(recording.distanceM, i18n.language)} km</small>
      </span>
      <Icon name="next" />
    </Link>
  )
}

/** Finished rides still on this phone: waiting for a network, or refused by the server. */
export function KeptRides() {
  const { t } = useTranslation()
  const { waiting, refused, dropRefused } = useRecording()
  return (
    <>
      {waiting ? (
        <p className="screen-note riding__note" role="status">
          {t('record.waiting', { count: waiting })}
        </p>
      ) : null}
      {refused ? (
        <>
          <p className="form-msg" role="status">
            <Icon name="alert" />
            {t('record.refused', { count: refused })}
          </p>
          <button type="button" className="btn btn-ghost" onClick={() => void dropRefused()}>
            {t('record.dropRefused')}
          </button>
        </>
      ) : null}
    </>
  )
}
