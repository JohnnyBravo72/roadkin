import type { ParseKeys } from 'i18next'
import { useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { addBike, updateBike, type Bike, type GarageErrorKey } from '../../lib/api/garage'
import { useOnline } from '../../pwa/useOnline'
import { MANUFACTURER_MAX, MODEL_MAX, readBikeForm, type BikeFieldError } from './bikeFields'
import { BikeTypePicker } from './BikeTypePicker'
import { BIKE_TYPES, type BikeType } from './bikeTypes'

interface BikeFormProps {
  /** The bike to edit; without one, a new bike (which also asks for the odometer). */
  bike?: Bike
  /** Saved: the bike's id. */
  onSaved: (bikeId: string) => void
}

function knownType(type: string | null | undefined): BikeType | null {
  return type && (BIKE_TYPES as readonly string[]).includes(type) ? (type as BikeType) : null
}

/** Add or edit a bike: manufacturer, model, type, engine size (and, for a new bike, the odometer). */
export function BikeForm({ bike, onSaved }: BikeFormProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const ids = useId()
  const fields = useRef<Record<BikeFieldError, HTMLInputElement | null>>({
    manufacturer: null,
    model: null,
    cc: null,
    odometer: null,
  })
  const [manufacturer, setManufacturer] = useState(bike?.manufacturer ?? '')
  const [model, setModel] = useState(bike?.model ?? '')
  const [type, setType] = useState<BikeType | null>(knownType(bike?.type))
  const [cc, setCc] = useState(bike?.cc ? String(bike.cc) : '')
  const [odometer, setOdometer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<BikeFieldError | GarageErrorKey | null>(null)

  async function save(event: FormEvent) {
    event.preventDefault()
    const read = readBikeForm({ manufacturer, model, type, cc, odometer: bike ? '' : odometer })
    if (!read.ok) {
      setError(read.error)
      fields.current[read.error]?.focus()
      return
    }
    setError(null)
    setBusy(true)
    const result = bike
      ? await updateBike(bike.id, read.fields).then((r) =>
          r.ok ? { ok: true as const, value: bike.id } : r,
        )
      : await addBike(read.fields, read.odometerKm)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    toast(bike ? t('garage.form.saved') : t('garage.form.added'))
    onSaved(result.value)
  }

  const field = (
    key: BikeFieldError,
    label: string,
    value: string,
    onChange: (text: string) => void,
    options: {
      max?: number
      numeric?: boolean
      placeholder?: string
      note?: string
      unit?: string
    },
  ) => (
    <div className="profile-field">
      <label className="profile-label" htmlFor={`${ids}-${key}`}>
        {label}
      </label>
      <div className="field">
        <input
          ref={(el) => {
            fields.current[key] = el
          }}
          id={`${ids}-${key}`}
          name={key}
          autoComplete="off"
          inputMode={options.numeric ? 'numeric' : undefined}
          maxLength={options.max}
          placeholder={options.placeholder}
          aria-invalid={error === key || undefined}
          aria-describedby={options.note ? `${ids}-${key}-note` : undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {options.unit ? (
          <span className="field__unit" aria-hidden="true">
            {options.unit}
          </span>
        ) : null}
      </div>
      {options.note ? (
        <p className="profile-note" id={`${ids}-${key}-note`}>
          {options.note}
        </p>
      ) : null}
    </div>
  )

  return (
    <form className="profile-form" noValidate onSubmit={(event) => void save(event)}>
      {field('manufacturer', t('garage.form.manufacturer'), manufacturer, setManufacturer, {
        max: MANUFACTURER_MAX,
        placeholder: t('garage.form.manufacturerPlaceholder'),
      })}
      {field('model', t('garage.form.model'), model, setModel, {
        max: MODEL_MAX,
        placeholder: t('garage.form.modelPlaceholder'),
      })}
      <BikeTypePicker value={type} onChange={setType} disabled={busy} />
      {field('cc', t('garage.form.cc'), cc, setCc, { numeric: true, unit: t('garage.ccUnit') })}
      {bike
        ? null
        : field('odometer', t('garage.form.odometer'), odometer, setOdometer, {
            numeric: true,
            unit: t('garage.kmUnit'),
            note: t('garage.form.odometerNote'),
          })}
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`garage.errors.${error}` as ParseKeys)}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online}>
        {t('garage.form.save')}
      </button>
      {!online ? <p className="profile-note">{t('garage.offline')}</p> : null}
    </form>
  )
}
