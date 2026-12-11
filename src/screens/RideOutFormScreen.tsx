import type { ParseKeys } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { paths } from '../app/paths'
import { BackButton } from '../components/BackButton'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { useMyBikes } from '../features/garage/useGarage'
import { useMyProfile } from '../features/profile/useMyProfile'
import { RideOutForm } from '../features/rideOut/RideOutForm'
import { draftFrom, newDraft } from '../features/rideOut/rideOutFields'
import { useMyRideOuts } from '../features/rideOut/useRideOuts'
import type { BikesVisibility } from '../lib/api/profile'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import './ProfileScreen.css'

/**
 * Posting a ride-out (/ride/new, M5 task 2): short by default, ?kind=long for a long one,
 * ?again=<id> to start from one of the rider's past rides ("Ride again", RK-135).
 */
export function RideOutFormScreen() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const again = params.get('again')
  const title = again ? t('rideOut.form.againTitle') : t('rideOut.form.newTitle')
  useDocumentTitle(title)
  const { status, user } = useAuth()

  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={paths.ride} />
      </div>
      <header className="profile-head">
        <span className="eyebrow">{t('screens.ride.title')}</span>
        <h1 className="h-l">{title}</h1>
        <p className="profile-note">{t('rideOut.form.intro')}</p>
      </header>
      {status === 'signedIn' && user ? (
        <PostRideOut
          riderId={user.id}
          kind={params.get('kind') === 'long' ? 'long' : 'short'}
          again={again}
        />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('rideOut.signInFirst')} />
      ) : null}
    </div>
  )
}

interface PostRideOutProps {
  riderId: string
  kind: 'short' | 'long'
  again: string | null
}

function PostRideOut({ riderId, kind, again }: PostRideOutProps) {
  const navigate = useNavigate()
  const bikes = useMyBikes(riderId).state
  const profile = useMyProfile(riderId).state
  const name = profile.status === 'ready' ? profile.profile.displayName : null
  const bikesVisibility = profile.status === 'ready' ? profile.profile.bikesVisibility : null
  const onPosted = () => void navigate(paths.ride, { replace: true })

  if (again) {
    return (
      <RideAgain
        riderId={riderId}
        rideId={again}
        bikes={bikes.status === 'ready' ? bikes.value : null}
        name={name}
        bikesVisibility={bikesVisibility}
        onPosted={onPosted}
      />
    )
  }
  return (
    <NewRide
      kind={kind}
      riderId={riderId}
      bikes={bikes.status === 'ready' ? bikes.value : null}
      name={name}
      bikesVisibility={bikesVisibility}
      onPosted={onPosted}
    />
  )
}

interface FormPartProps {
  riderId: string
  bikes: Parameters<typeof RideOutForm>[0]['bikes']
  name: string | null
  bikesVisibility: BikesVisibility | null
  onPosted: () => void
}

function NewRide({
  kind,
  riderId,
  bikes,
  name,
  bikesVisibility,
  onPosted,
}: FormPartProps & { kind: 'short' | 'long' }) {
  const [initial] = useState(() => newDraft(new Date(), kind))
  return (
    <RideOutForm
      key={kind}
      initial={initial.kind === kind ? initial : { ...initial, kind }}
      bikes={bikes}
      riderName={name}
      riderId={riderId}
      bikesVisibility={bikesVisibility}
      onPosted={onPosted}
    />
  )
}

/** "Ride again": the form filled from one of the rider's own past rides. */
function RideAgain({
  rideId,
  riderId,
  bikes,
  name,
  bikesVisibility,
  onPosted,
}: FormPartProps & { rideId: string }) {
  const { t } = useTranslation()
  const { state, reload } = useMyRideOuts(riderId)
  const [now] = useState(() => new Date())

  if (state.status === 'loading') {
    return (
      <p className="profile-note" aria-busy="true">
        {t('rideOut.form.loading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="profile-form__save">
        <p className="form-msg" role="alert">
          {t(`rideOut.errors.${state.error}` as ParseKeys)}
        </p>
        <button type="button" className="btn btn-ghost" onClick={reload}>
          {t('rideOut.retry')}
        </button>
      </div>
    )
  }
  const ride = state.value.find((item) => item.id === rideId && item.myRole === 'leader')
  return (
    <RideOutForm
      initial={ride ? draftFrom(ride, now) : newDraft(now)}
      bikes={bikes}
      riderName={name}
      riderId={riderId}
      bikesVisibility={bikesVisibility}
      onPosted={onPosted}
    />
  )
}
