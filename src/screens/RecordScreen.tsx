import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate } from 'react-router'
import { paths, recordedRidePath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { GapsCard } from '../features/recording/GapsCard'
import { howLong, hoursMinutes, rideKm } from '../features/recording/recordText'
import {
  useRecording,
  type EndedRide,
  type Recording,
} from '../features/recording/recordingContext'
import type { LongStop } from '../features/recording/rest'
import { RIDE_RULES, type EndedBy } from '../features/recording/rideLog'
import { StopBar } from '../features/recording/StopBar'
import { rideTime } from '../features/rideOut/rideText'
import { inNativeApp } from '../lib/nativeApp'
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
  const resting = ride.restingSince !== null
  const late = !resting && now - (ride.heardAt ?? 0) > GPS_LATE_MS

  return (
    <SubScreen title={t('record.recording')} className="record is-live" fallback={paths.ride}>
      <div className="record__body">
        <Numbers metres={ride.distanceM} ms={now - ride.startedAt - ride.restedMs(now)} />
        {resting ? (
          <div className="card record-still" role="status">
            <b>{t('record.rest.title')}</b>
            <span>{t('record.rest.text')}</span>
            <button type="button" className="btn btn-ghost" onClick={keepRecording}>
              {t('record.keep')}
            </button>
          </div>
        ) : null}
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
        ) : ride.phoneProblem ? (
          <p className="form-msg" role="alert">
            <Icon name="alert" />
            {t(`record.phone.${ride.phoneProblem}`)}
          </p>
        ) : late ? (
          <p className="form-msg" role="status">
            <Icon name="locate" />
            {t('record.waitingGps')}
          </p>
        ) : null}
        {ride.screenMayGoOff ? (
          <p className="form-msg">
            <Icon name="alert" />
            {t('record.screenOff')}
          </p>
        ) : null}
        <GapsCard gaps={ride.gaps} show={1} />
      </div>
      <StopBar onStop={stop} />
    </SubScreen>
  )
}

function Stopped({ ride }: { ride: Recording }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { save, keepRecording, endHere, discard } = useRecording()
  const [sure, setSure] = useState(false)
  const tooShort = ride.distanceM < RIDE_RULES.minRideM

  return (
    <SubScreen title={t('record.stopped')} className="record" fallback={paths.ride}>
      <div className="record__body">
        <Numbers
          metres={ride.distanceM}
          ms={ride.endedAt! - ride.startedAt - ride.restedMs(ride.endedAt!)}
        />
        {ride.endedBy && ride.endedBy !== 'rider' ? <EndedWhy by={ride.endedBy} /> : null}
        {ride.longStops.map((stop) => (
          <LongStopCard key={stop.from} stop={stop} onEnd={() => void endHere(stop.from)} />
        ))}
        {tooShort ? (
          <p className="form-msg" role="status">
            <Icon name="alert" />
            {t('record.tooShort')}
          </p>
        ) : null}
        <GapsCard gaps={ride.gaps} />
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

/** Why it ended by itself; in the app a long stop ends it only after 3 hours (D97). */
function EndedWhy({ by, minutes }: { by: Exclude<EndedBy, 'rider'>; minutes?: number }) {
  const { t } = useTranslation()
  return (
    <p className="record__say">
      {by === 'standing' && inNativeApp()
        ? t('record.rest.ended')
        : t(`record.end.${by}`, { minutes })}
    </p>
  )
}

/** Rode home, later took the car, and it is one ride: it can end at the stop between them (D97). */
function LongStopCard({ stop, onEnd }: { stop: LongStop; onEnd: () => void }) {
  const { t, i18n } = useTranslation()
  const [sure, setSure] = useState(false)
  const time = (at: number) => rideTime(new Date(at).toISOString(), i18n.language)
  return (
    <section className="card record-still">
      <b>{t('record.rest.stop', { time: howLong(stop.to - stop.from, t) })}</b>
      <span className="num">
        {time(stop.from)}–{time(stop.to)}
      </span>
      <span>{t('record.rest.ask')}</span>
      <button
        type="button"
        className="btn btn-ghost"
        onBlur={() => setSure(false)}
        onClick={() => (sure ? onEnd() : setSure(true))}
      >
        {t(sure ? 'record.rest.endSure' : 'record.rest.end')}
      </button>
    </section>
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
        {endedBy !== 'rider' ? <EndedWhy by={endedBy} minutes={ride.stopAfterMin} /> : null}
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
        {status === 'saved' ? (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              void navigate(recordedRidePath(ride.id), { replace: true })
              seen()
            }}
          >
            {t('record.end.see')}
          </button>
        ) : null}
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
