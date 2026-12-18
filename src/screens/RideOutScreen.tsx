import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { paths } from '../app/paths'
import { BackButton } from '../components/BackButton'
import { Icon } from '../components/icons/Icon'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { useLiveNow } from '../features/live/liveContext'
import { ReportButton } from '../features/report/ReportSheet'
import { RideJoin } from '../features/rideOut/RideJoin'
import { reportRideOut } from '../lib/api/reports'
import { RideLead } from '../features/rideOut/RideLead'
import { RideMeeting } from '../features/rideOut/RideMeeting'
import { RideOutCard } from '../features/rideOut/RideOutCard'
import { RidePlanChanged } from '../features/rideOut/RidePlanChanged'
import { RideRequests } from '../features/rideOut/RideRequests'
import { RideRiders } from '../features/rideOut/RideRiders'
import { ShareRide } from '../features/rideOut/ShareRide'
import { usePublicRideOut, useRideOut } from '../features/rideOut/useRideOut'
import type { RideOutErrorKey } from '../lib/api/rideOuts'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import '../features/rideOut/RideOut.css'

/**
 * One ride-out (/ride/<id>, M5 tasks 3 and 4; RK-100, RK-102, RK-146, RK-147): the ride as the
 * reader may see it (the meeting point and Directions for its riders only, "Plan changed" until
 * they tap "Got it"), joining, who rides and Share; for its leader, the requests, Edit, Cancel,
 * Move meeting point and who has seen a change. Also where a shared link opens: a visitor who
 * isn't signed in sees the link preview (decision H) and signs in to ask. Marked noindex either
 * way: a shared ride never belongs in a search engine.
 */
export function RideOutScreen() {
  const { status, user } = useAuth()
  const { rideId = '' } = useParams()

  return (
    <div className="wrap inner ride-page">
      <meta name="robots" content="noindex" />
      <div className="first-row backbar">
        <BackButton fallback={paths.ride} />
      </div>
      {status === 'signedIn' && user ? (
        <RidePage rideId={rideId} riderId={user.id} />
      ) : status === 'signedOut' ? (
        <RidePreview rideId={rideId} />
      ) : null}
    </div>
  )
}

function RidePage({ rideId, riderId }: { rideId: string; riderId: string }) {
  const { t } = useTranslation()
  const { state, reload } = useRideOut(rideId)
  const now = new Date(useLiveNow())
  const ride = state.status === 'ready' ? state.ride : null
  useDocumentTitle(
    ride?.destination ||
      (state.status === 'ready' ? t('rideOut.page.unavailable') : t('rideOut.page.title')),
  )

  if (state.status === 'loading') return <Loading />
  if (state.status === 'error') return <LoadFailed error={state.error} onRetry={reload} />
  if (!state.ride) return <Unavailable rideId={rideId} />

  return (
    <>
      <RideOutCard ride={state.ride} page now={now} />
      {/* What needs an answer first: a changed plan (riders), requests (the leader). */}
      <RidePlanChanged ride={state.ride} onConfirmed={reload} />
      <RideRequests ride={state.ride} members={state.members} onAnswered={reload} />
      <RideMeeting ride={state.ride} />
      <RideLead ride={state.ride} onChanged={reload} />
      <RideJoin ride={state.ride} riderId={riderId} onChanged={reload} />
      <RideRiders ride={state.ride} members={state.members} riderId={riderId} onChanged={reload} />
      {state.ride.visibility === 'everyone' && !state.ride.cancelled ? (
        <ShareRide ride={state.ride} />
      ) : null}
      {state.ride.myRole !== 'leader' ? <ReportRide rideId={rideId} /> : null}
    </>
  )
}

/** The link preview: the approximate card, and Sign in to ask to join. */
function RidePreview({ rideId }: { rideId: string }) {
  const { t } = useTranslation()
  const { state, reload } = usePublicRideOut(rideId)
  const now = new Date(useLiveNow())
  const ride = state.status === 'ready' ? state.ride : null
  useDocumentTitle(
    ride?.destination ||
      (state.status === 'ready' ? t('rideOut.page.unavailable') : t('rideOut.page.title')),
  )

  if (state.status === 'loading') return <Loading />
  if (state.status === 'error') return <LoadFailed error={state.error} onRetry={reload} />
  if (!state.ride) return <Unavailable signedOut />

  return (
    <>
      <RideOutCard ride={state.ride} page now={now} />
      <SignInFirst text={t('rideOut.preview.signIn')} />
    </>
  )
}

function ReportRide({ rideId }: { rideId: string }) {
  const { t } = useTranslation()
  return (
    <ReportButton
      label={t('report.ride')}
      send={(reason, note) => reportRideOut(rideId, reason, note)}
    />
  )
}

function Loading() {
  const { t } = useTranslation()
  return (
    <p className="screen-note" aria-busy="true">
      {t('rideOut.page.loading')}
    </p>
  )
}

function LoadFailed({ error, onRetry }: { error: RideOutErrorKey; onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="ride-section">
      <h1 className="h-l">{t('rideOut.page.title')}</h1>
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t(`rideOut.errors.${error}` as ParseKeys)}
      </p>
      <button type="button" className="btn btn-ghost" onClick={onRetry}>
        {t('rideOut.retry')}
      </button>
    </div>
  )
}

/**
 * Any reason looks the same: it has left, was cancelled, is only for some riders, never was, or
 * its leader declined, removed or blocked this rider (D74).
 */
function Unavailable({ signedOut = false, rideId }: { signedOut?: boolean; rideId?: string }) {
  const { t } = useTranslation()
  return (
    <div className="ride-section">
      <h1 className="h-l">{t('rideOut.page.unavailable')}</h1>
      <p className="screen-note">
        {signedOut ? t('rideOut.preview.unavailableText') : t('rideOut.page.unavailableText')}
      </p>
      {signedOut ? (
        <SignInFirst text={t('rideOut.preview.signInOthers')} />
      ) : (
        <Link to={paths.ride} className="btn btn-ghost">
          {t('rideOut.page.toRide')}
        </Link>
      )}
      {/* D74: a rider who was taken off it can still report it, whatever the reason. */}
      {rideId ? <ReportRide rideId={rideId} /> : null}
    </div>
  )
}
