import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate } from 'react-router'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { hoursMinutes, howLong, rideKm } from '../features/recording/recordText'
import {
  useRecording,
  type EndedRide,
  type Recording,
} from '../features/recording/recordingContext'
import { RIDE_RULES, unrecordedMs } from '../features/recording/rideLog'
import { StopBar } from '../features/recording/StopBar'
import { rideTime } from '../features/rideOut/rideText'
import '../features/recording/Recording.css'

/** Without a reading for this long the screen says so. Standing still, some phones send few. */
const GPS_LATE_MS = 30_000

/**
 * The ride being recorded (M8 task 3; D69, D93): distance, time and one large Stop, nothing else to
 * tap while moving, and never a speed (RK-150). After Stop: Save, Keep recording or Discard.
 */
export function RecordScreen() {
  const { status } = useAuth()
  const { ready, recording, ended } = useRecording()
  if (recording)
    return recording.endedAt === null ? <Live ride={recording} /> : <Stopped ride={recording} />
  if (ended) return <Ended ride={ended} />
  if (status === 'loading' || (status === 'signedIn' && !ready)) return null
  return <Navigate to={paths.ride} replace />
}

function Live({ ride }: { ride: Recording }) {
  const { t } = useTranslation()
  const { stop, keepRecording } = useRecording()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const late = now - (ride.heardAt ?? 0) > GPS_LATE_MS

  return (
    <SubScreen title={t('record.recording')} className="record is-live" fallback={paths.ride}>
      <div className="record__body">
        <Numbers metres={ride.distanceM} ms={now - ride.startedAt} />
        {ride.askStill ? (
          <div className="card record-still" role="alert">
            <b>{t('record.stillTitle')}</b>
            <span>{t('record.stillText')}</span>
            <button type="button" className="btn btn-primary" onClick={keepRecording}>
              {t('record.keep')}
            </button>
          </div>
        ) : null}
        {ride.gpsBlocked ? (
          <p className="form-msg" role="alert">
            <Icon name="alert" />
            {t('record.gpsBlocked')}
          </p>
        ) : late ? (
          <p className="form-msg" role="status">
            <Icon name="locate" />
            {t('record.waitingGps')}
          </p>
        ) : null}
        {!ride.screenOn ? (
          <p className="form-msg">
            <Icon name="alert" />
            {t('record.screenOff')}
          </p>
        ) : null}
        <Gaps gaps={ride.gaps} show={1} />
      </div>
      <StopBar onStop={stop} />
    </SubScreen>
  )
}

function Stopped({ ride }: { ride: Recording }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { save, keepRecording, discard } = useRecording()
  const [sure, setSure] = useState(false)
  const tooShort = ride.distanceM < RIDE_RULES.minRideM

  return (
    <SubScreen title={t('record.stopped')} className="record" fallback={paths.ride}>
      <div className="record__body">
        <Numbers metres={ride.distanceM} ms={ride.endedAt! - ride.startedAt} />
        {tooShort ? (
          <p className="form-msg" role="status">
            <Icon name="alert" />
            {t('record.tooShort')}
          </p>
        ) : null}
        <Gaps gaps={ride.gaps} />
      </div>
      <div className="record__actions">
        {tooShort ? null : (
          <button type="button" className="btn btn-primary" onClick={save}>
            {t('record.save')}
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={keepRecording}>
          {t('record.keep')}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onBlur={() => setSure(false)}
          onClick={() => {
            if (!sure) return setSure(true)
            void navigate(paths.ride, { replace: true })
            void discard()
          }}
        >
          <Icon name="trash" />
          {t(sure ? 'record.discardSure' : 'record.discard')}
        </button>
      </div>
    </SubScreen>
  )
}

function Ended({ ride }: { ride: EndedRide }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { seen } = useRecording()
  const { status, endedBy } = ride

  return (
    <SubScreen title={t(`record.end.${status}`)} className="record" fallback={paths.ride}>
      <div className="record__body" role="status" aria-busy={status === 'saving'}>
        <p className="record__km">
          <b className="num">{rideKm(ride.distanceM, i18n.language)}</b> <span>km</span>
        </p>
        {status === 'later' || status === 'refused' || status === 'tooShort' ? (
          <p className="record__say">{t(`record.end.${status}Text`)}</p>
        ) : null}
        {endedBy !== 'rider' ? <p className="record__say">{t(`record.end.${endedBy}`)}</p> : null}
      </div>
      <div className="record__actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={status === 'saving'}
          onClick={() => {
            void navigate(paths.ride, { replace: true })
            seen()
          }}
        >
          {t('record.end.done')}
        </button>
      </div>
    </SubScreen>
  )
}

function Numbers({ metres, ms }: { metres: number; ms: number }) {
  const { t, i18n } = useTranslation()
  return (
    <dl className="record__numbers">
      <div>
        <dt>{t('record.distance')}</dt>
        <dd className="record__km">
          <b className="num">{rideKm(metres, i18n.language)}</b> <span>km</span>
        </dd>
      </div>
      <div>
        <dt>{t('record.time')}</dt>
        <dd className="record__time num">{hoursMinutes(ms)}</dd>
      </div>
    </dl>
  )
}

/** What wasn't recorded, said plainly (D93); `show`: only the last ones. */
function Gaps({ gaps, show }: { gaps: Recording['gaps']; show?: number }) {
  const { t, i18n } = useTranslation()
  if (!gaps.length) return null
  const time = (at: number) => rideTime(new Date(at).toISOString(), i18n.language)
  return (
    <section className="card record-gaps">
      <h2>{t('record.gapsTitle', { time: howLong(unrecordedMs(gaps), t) })}</h2>
      <ul>
        {gaps.slice(show ? -show : 0).map(([from, to]) => (
          <li key={from} className="num">
            {t('record.gapRow', { from: time(from), to: time(to), time: howLong(to - from, t) })}
          </li>
        ))}
      </ul>
      <p>{t('record.gapsNote')}</p>
    </section>
  )
}
