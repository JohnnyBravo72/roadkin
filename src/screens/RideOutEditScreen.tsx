import type { ParseKeys } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { rideOutPath } from '../app/paths'
import { useGoBack } from '../app/useGoBack'
import { BackButton } from '../components/BackButton'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { useMyBikes } from '../features/garage/useGarage'
import { useMyProfile } from '../features/profile/useMyProfile'
import { MeetingPointForm } from '../features/rideOut/MeetingPointForm'
import { RideOutForm } from '../features/rideOut/RideOutForm'
import { draftForEdit } from '../features/rideOut/rideOutFields'
import { canMoveMeeting, isUpcoming } from '../features/rideOut/rideTimes'
import { useLeaderBike } from '../features/rideOut/useLeaderBike'
import { useRideOut } from '../features/rideOut/useRideOut'
import { editRideOut, type RideOut, type RideOutErrorKey } from '../lib/api/rideOuts'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import './ProfileScreen.css'

type LeaderScreen = 'edit' | 'meeting'

/**
 * The leader's screens for their ride (M5 task 4): Edit ride (/ride/<id>/edit, the posting form
 * filled in, until it leaves) and Move meeting point (/ride/<id>/meeting, until 12 hours after it
 * leaves). Saving goes back to the ride's page.
 */
export function RideOutEditScreen({ screen }: { screen: LeaderScreen }) {
  const { t } = useTranslation()
  const { rideId = '' } = useParams()
  const title = screen === 'edit' ? t('rideOut.edit.title') : t('rideOut.meeting.moveTitle')
  useDocumentTitle(title)
  const { status, user } = useAuth()

  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={rideOutPath(rideId)} />
      </div>
      <header className="profile-head">
        <span className="eyebrow">{t('screens.ride.title')}</span>
        <h1 className="h-l">{title}</h1>
        {screen === 'meeting' ? (
          <p className="profile-note">{t('rideOut.meeting.moveIntro')}</p>
        ) : null}
      </header>
      {status === 'signedIn' && user ? (
        screen === 'edit' ? (
          <EditRide riderId={user.id} rideId={rideId} />
        ) : (
          <MoveMeeting rideId={rideId} />
        )
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('rideOut.signInFirst')} />
      ) : null}
    </div>
  )
}

function EditRide({ riderId, rideId }: { riderId: string; rideId: string }) {
  const { state, reload } = useRideOut(rideId)
  const leaderBike = useLeaderBike(rideId)
  const bikes = useMyBikes(riderId).state
  const profile = useMyProfile(riderId).state
  const goBack = useGoBack(rideOutPath(rideId))
  // Whether the ride can still be edited, counted from when the screen opened.
  const [now] = useState(() => Date.now())

  if (state.status === 'loading' || leaderBike.state.status === 'loading') return <Loading />
  if (state.status === 'error' || leaderBike.state.status === 'error') {
    const error =
      state.status === 'error'
        ? state.error
        : (leaderBike.state as { error: RideOutErrorKey }).error
    return (
      <LoadFailed
        error={error}
        onRetry={() => {
          reload()
          leaderBike.reload()
        }}
      />
    )
  }
  const ride = state.ride
  if (!ride || ride.myRole !== 'leader' || !isUpcoming(ride, now)) {
    return <CantChange ride={ride} text="rideOut.edit.cantEdit" />
  }
  return (
    <RideOutForm
      initial={draftForEdit(ride, leaderBike.state.bikeId)}
      bikes={bikes.status === 'ready' ? bikes.value : null}
      riderName={profile.status === 'ready' ? profile.profile.displayName : null}
      riderId={riderId}
      bikesVisibility={profile.status === 'ready' ? profile.profile.bikesVisibility : null}
      editing={{
        joined: Math.max(0, ride.riderCount - 1),
        save: (fields) =>
          editRideOut(ride.id, fields, {
            meetingName: ride.meetingName,
            meetingPoint: ride.meetingPoint,
            startTown: ride.startTown,
          }),
      }}
      onPosted={goBack}
    />
  )
}

function MoveMeeting({ rideId }: { rideId: string }) {
  const { state, reload } = useRideOut(rideId)
  const goBack = useGoBack(rideOutPath(rideId))
  const [now] = useState(() => Date.now())

  if (state.status === 'loading') return <Loading />
  if (state.status === 'error') return <LoadFailed error={state.error} onRetry={reload} />
  const ride = state.ride
  if (!ride || ride.myRole !== 'leader' || !canMoveMeeting(ride, now)) {
    return <CantChange ride={ride} text="rideOut.meeting.cantMove" />
  }
  return <MeetingPointForm ride={ride} onSaved={goBack} />
}

function Loading() {
  const { t } = useTranslation()
  return (
    <p className="profile-note" aria-busy="true">
      {t('rideOut.page.loading')}
    </p>
  )
}

function LoadFailed({ error, onRetry }: { error: RideOutErrorKey; onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="profile-form__save">
      <p className="form-msg" role="alert">
        {t(`rideOut.errors.${error}` as ParseKeys)}
      </p>
      <button type="button" className="btn btn-ghost" onClick={onRetry}>
        {t('rideOut.retry')}
      </button>
    </div>
  )
}

/** Not the rider's own ride, or it has left (edit), or it was cancelled, or 12 hours have passed. */
function CantChange({ ride, text }: { ride: RideOut | null; text: ParseKeys }) {
  const { t } = useTranslation()
  return (
    <div className="profile-form__save">
      <p className="profile-note">{t(text)}</p>
      {ride ? (
        <Link className="btn btn-ghost" to={rideOutPath(ride.id)} replace>
          {t('rideOut.edit.toRide')}
        </Link>
      ) : null}
    </div>
  )
}
