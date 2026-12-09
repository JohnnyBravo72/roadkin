import type { ParseKeys } from 'i18next'
import { useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import {
  addServiceItem,
  deleteServiceItem,
  SERVICE_KINDS,
  today,
  updateServiceItem,
  type ServiceItem,
  type ServiceKind,
} from '../../lib/api/service'
import type { GarageErrorKey } from '../../lib/api/garage'
import { useOnline } from '../../pwa/useOnline'
import { readServiceForm, SERVICE_NAME_MAX, type ServiceFieldError } from './serviceFields'
import { serviceName } from './serviceText'

interface ServiceItemFormProps {
  bikeId: string
  /** The item to edit; without one, a new item. */
  item?: ServiceItem
  /** Saved or deleted. */
  onDone: () => void
}

type TextField = Exclude<ServiceFieldError, 'interval'>

/**
 * Add or edit a service item: what (oil, chain… or a name of its own), the interval in km,
 * months or both, and when it was last done (DESIGN.md §4 Garage). Editing also deletes.
 */
export function ServiceItemForm({ bikeId, item, onDone }: ServiceItemFormProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const ids = useId()
  const inputs = useRef<Partial<Record<TextField, HTMLInputElement | null>>>({})
  const [kind, setKind] = useState<ServiceKind>(item?.kind ?? 'service')
  const [name, setName] = useState(item?.name ?? '')
  const [intervalKm, setIntervalKm] = useState(item?.intervalKm ? String(item.intervalKm) : '')
  const [intervalMonths, setIntervalMonths] = useState(
    item?.intervalMonths ? String(item.intervalMonths) : '',
  )
  const [lastDoneOn, setLastDoneOn] = useState(item?.lastDoneOn ?? '')
  const [lastDoneKm, setLastDoneKm] = useState(
    item?.lastDoneKm !== null && item?.lastDoneKm !== undefined ? String(item.lastDoneKm) : '',
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ServiceFieldError | GarageErrorKey | null>(null)
  const [armed, setArmed] = useState(false)
  const now = today()

  async function save(event: FormEvent) {
    event.preventDefault()
    const read = readServiceForm(
      { kind, name, intervalKm, intervalMonths, lastDoneOn, lastDoneKm },
      now,
    )
    if (!read.ok) {
      setError(read.error)
      inputs.current[read.error === 'interval' ? 'intervalKm' : read.error]?.focus()
      return
    }
    setError(null)
    setBusy(true)
    const result = item
      ? await updateServiceItem(item.id, read.fields)
      : await addServiceItem(bikeId, read.fields)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    toast(item ? t('garage.service.form.saved') : t('garage.service.form.added'))
    onDone()
  }

  async function remove() {
    if (!item) return
    if (!armed) {
      setArmed(true)
      return
    }
    setArmed(false)
    setBusy(true)
    const result = await deleteServiceItem(item.id)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    toast(t('garage.service.form.deleted', { name: serviceName(item, t) }))
    onDone()
  }

  const field = (
    key: TextField,
    label: string,
    value: string,
    onChange: (text: string) => void,
    options: {
      type?: 'date'
      numeric?: boolean
      max?: number
      placeholder?: string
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
            inputs.current[key] = el
          }}
          id={`${ids}-${key}`}
          name={key}
          type={options.type}
          autoComplete="off"
          inputMode={options.numeric ? 'numeric' : undefined}
          maxLength={options.max}
          max={options.type === 'date' ? now : undefined}
          placeholder={options.placeholder}
          aria-invalid={
            error === key || (key === 'intervalKm' && error === 'interval') || undefined
          }
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {options.unit ? (
          <span className="field__unit" aria-hidden="true">
            {options.unit}
          </span>
        ) : null}
      </div>
    </div>
  )

  return (
    <form className="profile-form" noValidate onSubmit={(event) => void save(event)}>
      <fieldset className="service-kinds" disabled={busy}>
        <legend className="profile-label">{t('garage.service.form.kind')}</legend>
        <div className="service-kinds__grid">
          {SERVICE_KINDS.map((value) => (
            <label key={value} className="service-kind">
              <input
                type="radio"
                name={`${ids}-kind`}
                value={value}
                checked={kind === value}
                onChange={() => setKind(value)}
              />
              {t(`garage.service.kinds.${value}` as ParseKeys)}
            </label>
          ))}
        </div>
      </fieldset>
      {kind === 'other'
        ? field('name', t('garage.service.form.name'), name, setName, {
            max: SERVICE_NAME_MAX,
            placeholder: t('garage.service.form.namePlaceholder'),
          })
        : null}
      <fieldset className="service-group">
        <legend className="profile-label">{t('garage.service.form.every')}</legend>
        <div className="service-group__pair">
          {field('intervalKm', t('garage.service.form.intervalKm'), intervalKm, setIntervalKm, {
            numeric: true,
            unit: t('garage.kmUnit'),
          })}
          {field(
            'intervalMonths',
            t('garage.service.form.intervalMonths'),
            intervalMonths,
            setIntervalMonths,
            { numeric: true, max: 2 },
          )}
        </div>
        <p className="profile-note">{t('garage.service.form.everyNote')}</p>
      </fieldset>
      <fieldset className="service-group">
        <legend className="profile-label">{t('garage.service.form.last')}</legend>
        <div className="service-group__pair">
          {field('lastDoneOn', t('garage.service.form.lastDoneOn'), lastDoneOn, setLastDoneOn, {
            type: 'date',
          })}
          {field('lastDoneKm', t('garage.service.form.lastDoneKm'), lastDoneKm, setLastDoneKm, {
            numeric: true,
            unit: t('garage.kmUnit'),
          })}
        </div>
        <p className="profile-note">{t('garage.service.form.lastNote')}</p>
      </fieldset>
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`garage.errors.${error}` as ParseKeys)}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online}>
        {t('garage.service.form.save')}
      </button>
      {!online ? <p className="profile-note">{t('garage.offline')}</p> : null}
      {item ? (
        <button
          type="button"
          className={armed ? 'link-btn bike-delete is-armed' : 'link-btn bike-delete'}
          disabled={busy || !online}
          onClick={() => void remove()}
          onBlur={() => setArmed(false)}
        >
          {armed ? t('garage.service.form.deleteConfirm') : t('garage.service.form.delete')}
        </button>
      ) : null}
    </form>
  )
}
