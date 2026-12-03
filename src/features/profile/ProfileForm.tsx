import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import {
  LOCATION_VISIBILITIES,
  PROFILE_VISIBILITIES,
  saveMyProfile,
  type LocationVisibility,
  type MyProfile,
  type ProfileVisibility,
} from '../../lib/api/profile'
import { useOnline } from '../../pwa/useOnline'
import { ChoiceGroup } from './ChoiceGroup'
import { PhotoPicker, type PhotoDraft } from './PhotoPicker'
import { ProfileMessage, type ProfileMessageKey } from './ProfileMessage'
import { BIKE_MAX_LENGTH, fuelRangeValue, NAME_MAX_LENGTH, textValue } from './profileFields'

interface ProfileFormProps {
  profile: MyProfile
  /** After a successful save. */
  onSaved: (profile: MyProfile) => void
}

/** Edit profile: photo, name, motorcycle, fuel range and who sees the profile and location. */
export function ProfileForm({ profile, onSaved }: ProfileFormProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const ids = useId()
  const fuelInput = useRef<HTMLInputElement>(null)

  const [name, setName] = useState(profile.displayName ?? '')
  const [bike, setBike] = useState(profile.bikeModel ?? '')
  const [fuel, setFuel] = useState(profile.fuelRangeKm?.toString() ?? '')
  const [profileVisibility, setProfileVisibility] = useState(profile.profileVisibility)
  const [locationVisibility, setLocationVisibility] = useState(profile.locationVisibility)
  const [photo, setPhoto] = useState<PhotoDraft>({ kind: 'keep' })
  // A chosen photo still being made: saving now would leave it out.
  const [preparingPhoto, setPreparingPhoto] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ProfileMessageKey | null>(null)

  // A preview of a photo not saved yet lives until it is replaced or the form closes.
  useEffect(() => {
    if (photo.kind !== 'new') return
    const url = photo.previewUrl
    return () => URL.revokeObjectURL(url)
  }, [photo])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (preparingPhoto || busy) return
    const fuelRangeKm = fuelRangeValue(fuel)
    if (fuelRangeKm === undefined) {
      setError('fuelRange')
      fuelInput.current?.focus()
      return
    }
    setBusy(true)
    setError(null)
    const result = await saveMyProfile(
      profile,
      {
        displayName: textValue(name, NAME_MAX_LENGTH),
        bikeModel: textValue(bike, BIKE_MAX_LENGTH),
        fuelRangeKm,
        profileVisibility,
        locationVisibility,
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

  const profileChoices = PROFILE_VISIBILITIES.map((value: ProfileVisibility) => ({
    value,
    label: t(value === 'public' ? 'profile.profilePublic' : 'profile.profilePrivate'),
    hint: t(value === 'public' ? 'profile.profilePublicHint' : 'profile.profilePrivateHint'),
  }))
  const locationChoices = LOCATION_VISIBILITIES.map((value: LocationVisibility) => ({
    value,
    label: t(`profile.location.${value}.label`),
    hint: t(`profile.location.${value}.hint`),
  }))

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

      <ChoiceGroup
        legend={t('profile.profileVisibility')}
        name="profile-visibility"
        choices={profileChoices}
        value={profileVisibility}
        onChange={setProfileVisibility}
        disabled={busy}
      />

      <ChoiceGroup
        legend={t('profile.locationVisibility')}
        name="location-visibility"
        choices={locationChoices}
        value={locationVisibility}
        onChange={setLocationVisibility}
        disabled={busy}
        note={t('profile.locationNote')}
      />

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
