import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../../components/icons/Icon'
import { useToast } from '../../../components/toast/toastContext'
import {
  DAYS,
  deletePartnerPlace,
  savePartnerPlace,
  TEXT_LANGUAGES,
  type PartnerPlace,
  type PartnerTexts,
} from '../../../lib/api/partners'
import { useOnline } from '../../../pwa/useOnline'
import { useMapPicker } from '../../map/useMapPicker'
import type { LngLat } from '../../map/mapStyle'
import {
  ADDRESS_MAX,
  hoursForm,
  placeError,
  readHours,
  type HoursForm,
  type PlaceFieldError,
} from './placeFields'

/** 21 December 2026 was a Monday: the week's day names in the app's language. */
function dayName(index: number, language: string): string {
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, {
    weekday: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2026, 11, 21 + index)))
}

/**
 * One of a partner's places (M9 task 1, part 2b): its own name (when the partner has several), the
 * address, its point on the map, and opening hours as one open–close pair a day.
 */
export function PlaceForm({
  partnerId,
  place,
  onDone,
}: {
  partnerId: string
  place: PartnerPlace | null
  onDone: () => void
}) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const ids = useId()
  const pickPoint = useMapPicker()
  const [name, setName] = useState<PartnerTexts>(place?.name ?? {})
  const [address, setAddress] = useState(place?.address ?? '')
  const [point, setPoint] = useState<LngLat | null>(place ? [place.lng, place.lat] : null)
  const [hours, setHours] = useState<HoursForm>(hoursForm(place?.openingHours ?? null))
  const [error, setError] = useState<PlaceFieldError | 'failed' | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const languageName = new Intl.DisplayNames([i18n.language], { type: 'language' })

  async function save(event: FormEvent) {
    event.preventDefault()
    const tidyName = Object.fromEntries(
      Object.entries(name)
        .map(([lang, text]) => [lang, text?.trim() ?? ''])
        .filter(([, text]) => text !== ''),
    )
    const tidyAddress = address.trim()
    const read = readHours(hours)
    const wrong = placeError({
      name: tidyName,
      address: tidyAddress,
      point: point ? { lng: point[0], lat: point[1] } : null,
      hours: read,
    })
    if (wrong || !point || read === 'invalid') return setError(wrong ?? 'point')
    setBusy(true)
    setError(null)
    const result = await savePartnerPlace(place?.id ?? null, partnerId, {
      name: tidyName,
      address: tidyAddress,
      lng: point[0],
      lat: point[1],
      openingHours: read,
    })
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(t('admin.places.saved'))
    onDone()
  }

  async function remove() {
    if (!place) return
    if (!confirming) return setConfirming(true)
    setBusy(true)
    const result = await deletePartnerPlace(place.id)
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(t('admin.places.deleted'))
    onDone()
  }

  return (
    <form className="profile-form" noValidate onSubmit={(event) => void save(event)}>
      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-address`}>
          {t('admin.places.fields.address')}
        </label>
        <div className="field">
          <input
            id={`${ids}-address`}
            autoComplete="off"
            maxLength={ADDRESS_MAX}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
        </div>
      </div>
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-point`}>
          {t('admin.places.fields.point')}
        </span>
        <p className="profile-note num">
          {point ? `${point[1].toFixed(5)}, ${point[0].toFixed(5)}` : t('admin.places.noPoint')}
        </p>
        <button
          type="button"
          className="btn btn-ghost"
          aria-describedby={`${ids}-point`}
          disabled={busy}
          onClick={() =>
            pickPoint({
              title: t('admin.places.fields.point'),
              initial: point,
              onPick: setPoint,
            })
          }
        >
          {t(point ? 'admin.places.changePoint' : 'admin.places.pickPoint')}
        </button>
      </div>
      {TEXT_LANGUAGES.map((lang) => (
        <div className="profile-field" key={lang}>
          <label className="profile-label" htmlFor={`${ids}-name-${lang}`}>
            {t('admin.places.fields.name', { language: languageName.of(lang) })}
          </label>
          <div className="field">
            <input
              id={`${ids}-name-${lang}`}
              autoComplete="off"
              maxLength={80}
              value={name[lang] ?? ''}
              onChange={(event) => setName({ ...name, [lang]: event.target.value })}
            />
          </div>
        </div>
      ))}
      <fieldset className="profile-field admin-hours">
        <legend className="profile-label">{t('admin.places.fields.hours')}</legend>
        <p className="profile-note">{t('admin.places.hoursNote')}</p>
        {DAYS.map((day, index) => (
          <div className="admin-hours__day" key={day}>
            <span>{dayName(index, i18n.language)}</span>
            <input
              type="time"
              aria-label={t('admin.places.opens', { day: dayName(index, i18n.language) })}
              value={hours[day].opens}
              onChange={(event) =>
                setHours({ ...hours, [day]: { ...hours[day], opens: event.target.value } })
              }
            />
            <input
              type="time"
              aria-label={t('admin.places.closes', { day: dayName(index, i18n.language) })}
              value={hours[day].closes}
              onChange={(event) =>
                setHours({ ...hours, [day]: { ...hours[day], closes: event.target.value } })
              }
            />
          </div>
        ))}
      </fieldset>
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`admin.places.errors.${error}`)}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online}>
        {t('admin.places.save')}
      </button>
      {place ? (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => void remove()}
        >
          {t(confirming ? 'admin.partners.confirmDelete' : 'admin.places.delete')}
        </button>
      ) : null}
    </form>
  )
}
