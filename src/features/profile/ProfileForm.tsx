import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { saveMyProfile, setHandle, type MyProfile } from '../../lib/api/profile'
import { useOnline } from '../../pwa/useOnline'
import { useLongDate } from '../kin/useLongDate'
import { PhotoPicker, type PhotoDraft } from './PhotoPicker'
import { ProfileMessage, type ProfileMessageKey } from './ProfileMessage'
import {
  BIKE_MAX_LENGTH,
  fuelRangeValue,
  HANDLE_MAX_LENGTH,
  handleValue,
  isHandleFormat,
  NAME_MAX_LENGTH,
  nextHandleChange,
  textValue,
} from './profileFields'

interface ProfileFormProps {
  profile: MyProfile
  /** After a successful save. */
  onSaved: (profile: MyProfile) => void
}

/** Edit profile: photo, name, @handle, motorcycle and fuel range (the last two until M4). */
export function ProfileForm({ profile, onSaved }: ProfileFormProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const longDate = useLongDate()
  const ids = useId()
  const handleInput = useRef<HTMLInputElement>(null)
  const fuelInput = useRef<HTMLInputElement>(null)

  const [name, setName] = useState(profile.displayName ?? '')
  const [handle, setHandleText] = useState(profile.handle)
  const [bike, setBike] = useState(profile.bikeModel ?? '')
  const [fuel, setFuel] = useState(profile.fuelRangeKm?.toString() ?? '')
  const [photo, setPhoto] = useState<PhotoDraft>({ kind: 'keep' })
  // A chosen photo still being made: saving now would leave it out.
  const [preparingPhoto, setPreparingPhoto] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ProfileMessageKey | null>(null)
  // Once a new @handle is saved, the next save doesn't pick it again (it would be a no-op).
  const [savedHandle, setSavedHandle] = useState(profile.handle)

  // Picked less than 30 days ago: shown, not editable, with the day it may change.
  const [handleLockedUntil] = useState(() => nextHandleChange(profile.handleChangedAt))

  // A preview of a photo not saved yet lives until it is replaced or the form closes.
  useEffect(() => {
    if (photo.kind !== 'new') return
    const url = photo.previewUrl
    return () => URL.revokeObjectURL(url)
  }, [photo])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (preparingPhoto || busy) return
    const wantedHandle = handleValue(handle)
    if (!isHandleFormat(wantedHandle)) {
      setError('handleFormat')
      handleInput.current?.focus()
      return
    }
    const fuelRangeKm = fuelRangeValue(fuel)
    if (fuelRangeKm === undefined) {
      setError('fuelRange')
      fuelInput.current?.focus()
      return
    }
    setBusy(true)
    setError(null)

    // The @handle first: the database may refuse it (taken, too soon), and then nothing changes.
    let current = profile
    if (wantedHandle !== savedHandle) {
      const picked = await setHandle(wantedHandle)
      if (!picked.ok) {
        setBusy(false)
        setError(picked.error)
        if (picked.error.startsWith('handle')) handleInput.current?.focus()
        return
      }
      setSavedHandle(picked.value)
      setHandleText(picked.value)
      current = { ...profile, handle: picked.value, handleChangedAt: new Date().toISOString() }
    }

    const result = await saveMyProfile(
      current,
      {
        displayName: textValue(name, NAME_MAX_LENGTH),
        bikeModel: textValue(bike, BIKE_MAX_LENGTH),
        fuelRangeKm,
      },
      photo,
    )
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    toast(t('profile.saved'))
    onSaved(result.value)
  }

  const handleError =
    error === 'handleFormat' ||
    error === 'handleReserved' ||
    error === 'handleTaken' ||
    error === 'handleTooSoon'

  return (
    <form className="profile-form" noValidate onSubmit={(event) => void save(event)}>
      <PhotoPicker
        savedPath={profile.avatarPath}
        draft={photo}
        onChange={setPhoto}
        working={preparingPhoto}
        onWorking={setPreparingPhoto}
        disabled={busy}
      />

      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-name`}>
          {t('profile.name')}
        </label>
        <div className="field">
          <Icon name="user" />
          <input
            id={`${ids}-name`}
            name="name"
            autoComplete="name"
            maxLength={NAME_MAX_LENGTH}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </div>

      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-handle`}>
          {t('profile.handle')}
        </label>
        <div className="field">
          <span className="field__prefix" aria-hidden="true">
            @
          </span>
          <input
            ref={handleInput}
            id={`${ids}-handle`}
            name="handle"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={HANDLE_MAX_LENGTH}
            readOnly={handleLockedUntil !== null}
            aria-describedby={`${ids}-handle-note`}
            aria-invalid={handleError || undefined}
            value={handle}
            onChange={(event) => setHandleText(event.target.value)}
          />
        </div>
        <p className="profile-note" id={`${ids}-handle-note`}>
          {handleLockedUntil
            ? t('profile.handleLocked', { date: longDate(handleLockedUntil.toISOString()) })
            : profile.handleChangedAt
              ? t('profile.handleNote')
              : t('profile.handleFirstNote')}
        </p>
      </div>

      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-bike`}>
          {t('profile.bike')}
        </label>
        <div className="field">
          <Icon name="moto" />
          <input
            id={`${ids}-bike`}
            name="bike"
            autoComplete="off"
            maxLength={BIKE_MAX_LENGTH}
            placeholder={t('profile.bikePlaceholder')}
            value={bike}
            onChange={(event) => setBike(event.target.value)}
          />
        </div>
      </div>

      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-fuel`}>
          {t('profile.fuelRange')}
        </label>
        <div className="field">
          <Icon name="fuel" />
          <input
            ref={fuelInput}
            id={`${ids}-fuel`}
            name="fuel-range"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            aria-describedby={`${ids}-fuel-note`}
            aria-invalid={error === 'fuelRange' || undefined}
            value={fuel}
            onChange={(event) => setFuel(event.target.value.replace(/\D/g, ''))}
          />
          <span className="field__unit" aria-hidden="true">
            {t('profile.km')}
          </span>
        </div>
        <p className="profile-note" id={`${ids}-fuel-note`}>
          {t('profile.fuelRangeNote')}
        </p>
      </div>

      <div className="profile-form__save">
        <ProfileMessage error={error} />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!online || busy || preparingPhoto}
          aria-busy={busy || preparingPhoto}
        >
          {t('profile.save')}
        </button>
        {online ? null : <p className="profile-note">{t('profile.offline')}</p>}
      </div>
    </form>
  )
}
