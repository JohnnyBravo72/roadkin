import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { bikePath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { BikeThumb } from '../features/garage/BikeThumb'
import { GarageMessage } from '../features/garage/GarageMessage'
import { NextService } from '../features/garage/NextService'
import { bikeDetails } from '../features/garage/bikeText'
import { useMyBikes } from '../features/garage/useGarage'
import { bikeLabel, needsCompleting, setMainBike, type Bike } from '../lib/api/garage'
import { useOnline } from '../pwa/useOnline'
import '../features/garage/Garage.css'

/** The most bikes a rider keeps (the database refuses an 11th). */
const MAX_BIKES = 10

/** Garage (RK-165, D41): the rider's bikes, the main bike first with its "Main" pill. */
export function GarageScreen() {
  const { t } = useTranslation()
  const { status, user } = useAuth()

  return (
    <SubScreen title={t('garage.title')} intro={t('garage.intro')} fallback={paths.home}>
      {status === 'signedIn' && user ? (
        <BikeList riderId={user.id} />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('garage.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}

function BikeList({ riderId }: { riderId: string }) {
  const { t } = useTranslation()
  const { state, reload } = useMyBikes(riderId)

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
        <button type="button" className="btn btn-ghost" onClick={reload}>
          {t('garage.retry')}
        </button>
      </div>
    )
  }

  const bikes = state.value
  return (
    <>
      {bikes.length === 0 ? (
        <div className="card garage-empty">
          <Icon name="moto" />
          <p>{t('garage.empty')}</p>
        </div>
      ) : (
        <ul className="bike-list">
          {bikes.map((bike) => (
            <BikeRow key={bike.id} bike={bike} onChanged={reload} />
          ))}
        </ul>
      )}
      {bikes.length < MAX_BIKES ? (
        <Link to={paths.garageNew} className="btn btn-primary">
          <Icon name="plus" />
          {t('garage.add')}
        </Link>
      ) : (
        <p className="profile-note">{t('garage.errors.tooMany')}</p>
      )}
      {bikes.length > 1 ? <p className="profile-note">{t('garage.mainNote')}</p> : null}
    </>
  )
}

function BikeRow({ bike, onChanged }: { bike: Bike; onChanged: () => void }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const name = bikeLabel(bike)

  async function makeMain() {
    setBusy(true)
    const result = await setMainBike(bike.id)
    setBusy(false)
    if (!result.ok) {
      toast(t(`garage.errors.${result.error}`), { icon: 'alert' })
      return
    }
    toast(t('garage.madeMain', { name }))
    onChanged()
  }

  return (
    <li className="card bike-row">
      <Link to={bikePath(bike.id)} className="bike-row__link">
        <BikeThumb bike={bike} />
        <span className="bike-row__text">
          <b>{name}</b>
          <small>{bikeDetails(bike, t, i18n.language)}</small>
          {needsCompleting(bike) ? (
            <small className="bike-row__todo">{t('garage.complete.short')}</small>
          ) : null}
          <NextService bikeId={bike.id} />
        </span>
      </Link>
      {bike.isMain ? (
        <span className="main-pill">
          <Icon name="check" />
          {t('garage.main')}
        </span>
      ) : (
        <button
          type="button"
          className="link-btn bike-row__set"
          disabled={busy || !online}
          aria-label={t('garage.setMainLabel', { name })}
          onClick={() => void makeMain()}
        >
          {t('garage.setMain')}
        </button>
      )}
    </li>
  )
}
