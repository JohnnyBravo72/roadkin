import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { bikePath, paths } from '../app/paths'
import { BackButton } from '../components/BackButton'
import { Icon } from '../components/icons/Icon'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { ProfileMessage } from '../features/profile/ProfileMessage'
import { BikeThumb } from '../features/garage/BikeThumb'
import { bikeDetails, formatNumber } from '../features/garage/bikeText'
import { readCc, wholeNumber, ODOMETER_MAX } from '../features/garage/bikeFields'
import { GarageMessage } from '../features/garage/GarageMessage'
import { ServiceCard } from '../features/garage/ServiceCard'
import { useMyBike } from '../features/garage/useGarage'
import {
  addBikePhoto,
  addOdometerReading,
  bikeLabel,
  deleteBike,
  freePosition,
  needsCompleting,
  removeBikePhoto,
  setMainBike,
  type Bike,
  setBikeCc,
  type GarageErrorKey,
} from '../lib/api/garage'
import { PHOTO_ACCEPT, type PhotoErrorKey } from '../lib/image/avatarImage'
import { makeBikePhoto } from '../lib/image/bikeImage'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useOnline } from '../pwa/useOnline'
import '../features/garage/Garage.css'
import './ProfileScreen.css'

/** One of the rider's bikes (/garage/<id>): Main, service items, photos, odometer, edit, delete. */
export function BikeScreen() {
  const { t } = useTranslation()
  const { bikeId = '' } = useParams()
  const { status, user } = useAuth()

  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={paths.garage} />
      </div>
      {status === 'signedIn' && user ? (
        <BikeView riderId={user.id} bikeId={bikeId} />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('garage.signInFirst')} />
      ) : null}
    </div>
  )
}

function BikeView({ riderId, bikeId }: { riderId: string; bikeId: string }) {
  const { t, i18n } = useTranslation()
  const { state, reload } = useMyBike(riderId, bikeId)
  const title = state.status === 'ready' ? bikeLabel(state.value) : t('garage.title')
  useDocumentTitle(title)

  if (state.status !== 'ready') {
    return (
      <>
        <header className="profile-head">
          <span className="eyebrow">{t('garage.title')}</span>
          <h1 className="h-l">{title}</h1>
        </header>
        {state.status === 'loading' ? (
          <p className="profile-note" aria-busy="true">
            {t('garage.loading')}
          </p>
        ) : (
          <div className="profile-form__save">
            <GarageMessage error={state.error} />
            {state.error === 'notFound' ? null : (
              <button type="button" className="btn btn-ghost" onClick={reload}>
                {t('garage.retry')}
              </button>
            )}
          </div>
        )}
      </>
    )
  }

  const bike = state.value
  return (
    <>
      <BikeThumb bike={bike} className="bike-cover" />
      <header className="profile-head">
        <span className="eyebrow">{t('garage.title')}</span>
        <h1 className="h-l">{title}</h1>
        <p className="profile-note">{bikeDetails(bike, t, i18n.language)}</p>
      </header>
      <div className="bike-stack">
        <MainCard bike={bike} onChanged={reload} />
        {needsCompleting(bike) ? (
          <section className="card bike-card">
            <h2 className="h-m">{t('garage.complete.title')}</h2>
            <p className="profile-note">{t('garage.complete.text')}</p>
            <Link to={bikePath(bike.id, true)} className="btn btn-ghost">
              {t('garage.complete.action')}
            </Link>
          </section>
        ) : null}
        <ServiceCard bike={bike} onChanged={reload} />
        <Photos riderId={riderId} bike={bike} onChanged={reload} />
        <Odometer bike={bike} onChanged={reload} />
        <section className="bike-actions">
          <Link to={bikePath(bike.id, true)} className="btn btn-ghost">
            {t('garage.edit')}
          </Link>
          <DeleteBike riderId={riderId} bike={bike} />
        </section>
      </div>
    </>
  )
}

function MainCard({ bike, onChanged }: { bike: Bike; onChanged: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [busy, setBusy] = useState(false)

  async function makeMain() {
    setBusy(true)
    const result = await setMainBike(bike.id)
    setBusy(false)
    if (!result.ok) {
      toast(t(`garage.errors.${result.error}`), { icon: 'alert' })
      return
    }
    toast(t('garage.madeMain', { name: bikeLabel(bike) }))
    onChanged()
  }

  return (
    <section className="card bike-card">
      {bike.isMain ? (
        <>
          <span className="main-pill">
            <Icon name="check" />
            {t('garage.main')}
          </span>
          <p className="profile-note">{t('garage.isMainNote')}</p>
        </>
      ) : (
        <>
          <p className="profile-note">{t('garage.notMainNote')}</p>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy || !online}
            onClick={() => void makeMain()}
          >
            {t('garage.setMain')}
          </button>
        </>
      )}
    </section>
  )
}

function Photos({
  riderId,
  bike,
  onChanged,
}: {
  riderId: string
  bike: Bike
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const online = useOnline()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<GarageErrorKey | PhotoErrorKey | null>(null)
  const name = bikeLabel(bike)
  const full = freePosition(bike.photos) === null

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    setBusy(true)
    const made = await makeBikePhoto(file)
    const result = made.ok ? await addBikePhoto(riderId, bike, made.image) : made
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onChanged()
  }

  async function remove(photoId: string) {
    const photo = bike.photos.find((p) => p.id === photoId)
    if (!photo) return
    setBusy(true)
    const result = await removeBikePhoto(photo)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onChanged()
  }

  const photoError =
    error === 'photoType' || error === 'photoTooLarge' || error === 'photoUnreadable'
  return (
    <section className="card bike-card" aria-labelledby={`photos-${bike.id}`}>
      <h2 className="h-m" id={`photos-${bike.id}`}>
        {t('garage.photos.title')}
      </h2>
      {bike.photos.length ? (
        <ul className="bike-photos">
          {bike.photos.map((photo, index) => (
            <li key={photo.id}>
              <BikeThumb bike={bike} path={photo.path} className="bike-photo" />
              <button
                type="button"
                className="iconbtn bike-photo__remove"
                aria-label={
                  index === 0
                    ? t('garage.photos.removeCover', { name })
                    : t('garage.photos.remove', { name })
                }
                disabled={busy || !online}
                onClick={() => void remove(photo.id)}
              >
                <Icon name="x" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="profile-note">{t('garage.photos.note')}</p>
      {photoError ? <ProfileMessage error={error} /> : <GarageMessage error={error} />}
      <input
        ref={input}
        type="file"
        accept={PHOTO_ACCEPT}
        hidden
        onChange={(event) => void choose(event)}
      />
      <button
        type="button"
        className="btn btn-ghost"
        disabled={busy || !online || full}
        aria-busy={busy}
        onClick={() => input.current?.click()}
      >
        <Icon name="camera" />
        {busy ? t('garage.photos.working') : t('garage.photos.add')}
      </button>
    </section>
  )
}

function Odometer({ bike, onChanged }: { bike: Bike; onChanged: () => void }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<GarageErrorKey | 'odometer' | null>(null)

  async function save(event: FormEvent) {
    event.preventDefault()
    const km = wholeNumber(text)
    if (km === null || km === 'invalid' || km > ODOMETER_MAX) {
      setError('odometer')
      return
    }
    setError(null)
    setBusy(true)
    const result = await addOdometerReading(bike.id, km)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setText('')
    toast(t('garage.odometer.saved'))
    onChanged()
  }

  return (
    <section className="card bike-card" aria-labelledby={`odo-${bike.id}`}>
      <h2 className="h-m" id={`odo-${bike.id}`}>
        {t('garage.odometer.title')}
      </h2>
      <p className="bike-odo num">
        {bike.odometerKm === null
          ? t('garage.odometer.unknown')
          : t('garage.km', { km: formatNumber(bike.odometerKm, i18n.language) })}
      </p>
      <form className="bike-odo__form" noValidate onSubmit={(event) => void save(event)}>
        <label className="profile-label" htmlFor={`odo-input-${bike.id}`}>
          {t('garage.odometer.update')}
        </label>
        <div className="field">
          <input
            id={`odo-input-${bike.id}`}
            inputMode="numeric"
            autoComplete="off"
            aria-invalid={error === 'odometer' || undefined}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <span className="field__unit" aria-hidden="true">
            {t('garage.kmUnit')}
          </span>
        </div>
        <GarageMessage error={error} />
        <button type="submit" className="btn btn-ghost" disabled={busy || !online || !text}>
          {t('garage.odometer.save')}
        </button>
      </form>
      <EngineSize bike={bike} onChanged={onChanged} />
    </section>
  )
}

/**
 * The engine size, in the odometer's card and changed the same way (small fixes, F9): one field,
 * "Add engine size" while there is none. Edit bike has it too; Add bike doesn't (D81).
 */
function EngineSize({ bike, onChanged }: { bike: Bike; onChanged: () => void }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<GarageErrorKey | 'cc' | null>(null)

  async function save(event: FormEvent) {
    event.preventDefault()
    const cc = readCc(text)
    if (cc === 'invalid' || cc === null) {
      setError('cc')
      return
    }
    setError(null)
    setBusy(true)
    const result = await setBikeCc(bike.id, cc)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setText('')
    toast(t('garage.engine.saved'))
    onChanged()
  }

  return (
    <form className="bike-odo__form" noValidate onSubmit={(event) => void save(event)}>
      {bike.cc === null ? null : (
        <p className="bike-odo num">
          {t('garage.cc', { cc: formatNumber(bike.cc, i18n.language) })}
        </p>
      )}
      <label className="profile-label" htmlFor={`cc-input-${bike.id}`}>
        {t(bike.cc === null ? 'garage.engine.add' : 'garage.engine.change')}
      </label>
      <div className="field">
        <input
          id={`cc-input-${bike.id}`}
          inputMode="numeric"
          autoComplete="off"
          aria-invalid={error === 'cc' || undefined}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <span className="field__unit" aria-hidden="true">
          {t('garage.ccUnit')}
        </span>
      </div>
      <GarageMessage error={error} />
      <button type="submit" className="btn btn-ghost" disabled={busy || !online || !text}>
        {t('garage.engine.save')}
      </button>
    </form>
  )
}

function DeleteBike({ riderId, bike }: { riderId: string; bike: Bike }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const navigate = useNavigate()
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)

  async function remove() {
    if (!armed) {
      setArmed(true)
      return
    }
    setArmed(false)
    setBusy(true)
    const result = await deleteBike(riderId, bike.id)
    setBusy(false)
    if (!result.ok) {
      toast(t(`garage.errors.${result.error}`), { icon: 'alert' })
      return
    }
    toast(t('garage.deleted', { name: bikeLabel(bike) }))
    void navigate(paths.garage, { replace: true })
  }

  return (
    <button
      type="button"
      className={armed ? 'btn btn-ghost bike-delete is-armed' : 'btn btn-ghost bike-delete'}
      disabled={busy || !online}
      onClick={() => void remove()}
      onBlur={() => setArmed(false)}
    >
      <Icon name="trash" />
      {armed ? t('garage.deleteConfirm') : t('garage.delete')}
    </button>
  )
}
