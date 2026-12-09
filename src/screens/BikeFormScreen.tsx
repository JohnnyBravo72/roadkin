import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { bikePath, paths } from '../app/paths'
import { BackButton } from '../components/BackButton'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { BikeForm } from '../features/garage/BikeForm'
import { GarageMessage } from '../features/garage/GarageMessage'
import { useMyBike } from '../features/garage/useGarage'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import '../features/garage/Garage.css'
import './ProfileScreen.css'

/** Add a bike (/garage/new) or edit one (/garage/<id>/edit). */
export function BikeFormScreen() {
  const { t } = useTranslation()
  const { bikeId } = useParams()
  const title = bikeId ? t('garage.form.editTitle') : t('garage.form.newTitle')
  useDocumentTitle(title)
  const { status, user } = useAuth()

  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={bikeId ? bikePath(bikeId) : paths.garage} />
      </div>
      <header className="profile-head">
        <span className="eyebrow">{t('garage.title')}</span>
        <h1 className="h-l">{title}</h1>
      </header>
      {status === 'signedIn' && user ? (
        bikeId ? (
          <EditBike riderId={user.id} bikeId={bikeId} />
        ) : (
          <NewBike />
        )
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('garage.signInFirst')} />
      ) : null}
    </div>
  )
}

function NewBike() {
  const navigate = useNavigate()
  // The new bike's page replaces the form, so Back from it returns to the Garage.
  return <BikeForm onSaved={(id) => void navigate(bikePath(id), { replace: true })} />
}

function EditBike({ riderId, bikeId }: { riderId: string; bikeId: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { state, reload } = useMyBike(riderId, bikeId)

  if (state.status === 'loading') {
    return (
      <p className="profile-note" aria-busy="true">
        {t('garage.loading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="profile-form__save">
        <GarageMessage error={state.error} />
        {state.error === 'notFound' ? null : (
          <button type="button" className="btn btn-ghost" onClick={reload}>
            {t('garage.retry')}
          </button>
        )}
      </div>
    )
  }
  return <BikeForm bike={state.value} onSaved={() => void navigate(-1)} />
}
