import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { InfoRow, RowList } from '../components/screen/RowLink'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { RouteMap } from '../features/map/RouteMap'
import { GapsCard } from '../features/recording/GapsCard'
import { howLong, rideKm } from '../features/recording/recordText'
import { rideDay, rideTime, rideWhen } from '../features/rideOut/rideText'
import { bikeLabel } from '../lib/api/garage'
import { myRide, rideTrack, type RecordedRide } from '../lib/api/rideHistory'
import { discardRide } from '../lib/api/rides'
import { useOnline } from '../pwa/useOnline'
import '../features/recording/Recording.css'

/**
 * One recorded ride (RK-109): its map for 30 days (D23), drawn in the recorded pieces with nothing
 * across a gap (D93), km, times and bike, and Delete. Never a speed (RK-150). Only the rider sees it.
 */
export function RecordedRideScreen() {
  const { rideId = '' } = useParams()
  const { t } = useTranslation()
  const { status } = useAuth()
  if (status === 'signedIn') return <Ride key={rideId} id={rideId} />
  return (
    <SubScreen title={t('rides.ride')} eyebrow={t('rides.title')} fallback={paths.rideHistory}>
      {status === 'signedOut' ? <SignInFirst text={t('rides.signIn')} /> : null}
    </SubScreen>
  )
}

type State = 'loading' | 'failed' | 'gone' | RecordedRide

function Ride({ id }: { id: string }) {
  const { t, i18n } = useTranslation()
  const [state, setState] = useState<State>('loading')
  useEffect(() => {
    let current = true
    void myRide(id).then((result) => {
      if (current) setState(result.ok ? (result.value ?? 'gone') : 'failed')
    })
    return () => {
      current = false
    }
  }, [id])

  const ride = typeof state === 'object' ? state : null
  return (
    <SubScreen
      title={ride ? rideWhen(ride.startedAt, t, i18n.language) : t('rides.ride')}
      eyebrow={t('rides.title')}
      fallback={paths.rideHistory}
    >
      {ride ? (
        <Details ride={ride} />
      ) : (
        <p className="screen-note" aria-busy={state === 'loading'}>
          {t(
            state === 'loading'
              ? 'rides.loading'
              : state === 'gone'
                ? 'rides.gone'
                : 'rides.failed',
          )}
        </p>
      )}
    </SubScreen>
  )
}

function Details({ ride }: { ride: RecordedRide }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  return (
    <>
      <p className="record__km">
        <b className="num">{rideKm(ride.distanceM, lang)}</b> <span>km</span>
      </p>
      {ride.endedBy !== 'rider' ? <p className="record__say">{t('rides.byItself')}</p> : null}
      {ride.trackUntil ? <Track ride={ride} until={ride.trackUntil} /> : null}
      {!ride.trackUntil ? <p className="screen-note">{t('rides.mapGone')}</p> : null}
      <RowList>
        <InfoRow label={t('rides.moving')}>{howLong(ride.movingS * 1000, t)}</InfoRow>
        <InfoRow label={t('rides.times')}>
          <span className="num">
            {rideTime(ride.startedAt, lang)}–{rideTime(ride.endedAt, lang)}
          </span>
        </InfoRow>
        {ride.bike ? <InfoRow label={t('rides.bike')}>{bikeLabel(ride.bike)}</InfoRow> : null}
        {/* Once the times of the gaps are gone, how long they were in all stays. */}
        {!ride.gaps.length && ride.unrecordedS ? (
          <InfoRow label={t('rides.unrecorded')}>{howLong(ride.unrecordedS * 1000, t)}</InfoRow>
        ) : null}
      </RowList>
      <GapsCard gaps={ride.gaps} />
      <Delete id={ride.id} />
    </>
  )
}

function Track({ ride, until }: { ride: RecordedRide; until: string }) {
  const { t, i18n } = useTranslation()
  const [pieces, setPieces] = useState<[number, number][][] | null>(null)
  useEffect(() => {
    let current = true
    void rideTrack(ride.id).then((result) => {
      if (current && result.ok) setPieces(result.value)
    })
    return () => {
      current = false
    }
  }, [ride.id])
  if (!pieces?.length) return null
  return (
    <div>
      <RouteMap line={pieces.flat()} pieces={pieces} label={t('rides.mapLabel')} />
      <p className="screen-note ride-map__note">
        {pieces.length > 1 ? `${t('rides.mapBreaks')} ` : ''}
        {t('rides.mapUntil', { day: rideDay(until, t, i18n.language) })}
      </p>
    </div>
  )
}

function Delete({ id }: { id: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const online = useOnline()
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  async function remove() {
    if (!sure) return setSure(true)
    setBusy(true)
    const ok = await discardRide(id)
    setBusy(false)
    if (!ok) return toast(t('rides.failed'), { icon: 'alert' })
    toast(t('rides.deleted'))
    void navigate(paths.rideHistory, { replace: true })
  }
  return (
    <button
      type="button"
      className="btn btn-ghost"
      disabled={!online || busy}
      aria-busy={busy}
      onBlur={() => setSure(false)}
      onClick={() => void remove()}
    >
      <Icon name="trash" />
      {t(sure ? 'record.discardSure' : 'rides.delete')}
    </button>
  )
}
