import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { servicePath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import type { Bike, GarageErrorKey } from '../../lib/api/garage'
import { markServiceDone, MAX_SERVICE_ITEMS, type ServiceRow } from '../../lib/api/service'
import { useOnline } from '../../pwa/useOnline'
import { ODOMETER_MAX, wholeNumber } from './bikeFields'
import { GarageMessage } from './GarageMessage'
import { serviceName, serviceShare, serviceWhen } from './serviceText'
import { useBikeService } from './useGarage'

interface ServiceCardProps {
  bike: Bike
  /** Something changed that the rest of the bike page shows too (Done can save an odometer km). */
  onChanged: () => void
}

/**
 * A bike's service items (RK-166, RK-167): name, when it is due with a thin bar (green, gold when
 * soon or due, never red), Done. Each opens its form; Add service item under them.
 */
export function ServiceCard({ bike, onChanged }: ServiceCardProps) {
  const { t } = useTranslation()
  const heading = useId()
  const { state, reload } = useBikeService(bike.id)

  return (
    <section className="card bike-card" aria-labelledby={heading}>
      <h2 className="h-m" id={heading}>
        {t('garage.service.title')}
      </h2>
      {state.status === 'loading' ? (
        <p className="profile-note" aria-busy="true">
          {t('garage.service.loading')}
        </p>
      ) : state.status === 'error' ? (
        <>
          <GarageMessage error={state.error} />
          <button type="button" className="btn btn-ghost" onClick={reload}>
            {t('garage.retry')}
          </button>
        </>
      ) : (
        <>
          {state.value.items.length ? (
            <ul className="service-list">
              {state.value.items.map((row) => (
                <ServiceItemRow key={row.id} bike={bike} row={row} onDone={onChanged} />
              ))}
            </ul>
          ) : (
            <p className="profile-note">{t('garage.service.empty')}</p>
          )}
          {state.value.odometerCheck && state.value.items.some((row) => row.intervalKm) ? (
            <p className="profile-note">{t('garage.service.odometerCheck')}</p>
          ) : null}
          {state.value.items.length < MAX_SERVICE_ITEMS ? (
            <Link to={servicePath(bike.id)} className="btn btn-ghost">
              <Icon name="plus" />
              {t('garage.service.add')}
            </Link>
          ) : (
            <p className="profile-note">{t('garage.errors.tooManyItems')}</p>
          )}
        </>
      )}
    </section>
  )
}

function ServiceItemRow({
  bike,
  row,
  onDone,
}: {
  bike: Bike
  row: ServiceRow
  onDone: () => void
}) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const name = serviceName(row, t)
  const share = serviceShare(row)
  const tone = row.status.due === 'due' || row.status.due === 'soon' ? 'is-soon' : 'is-ok'

  return (
    <li className="service-row">
      <div className="service-row__head">
        <Link to={servicePath(bike.id, row.id)} className="service-row__link">
          <b>{name}</b>
          <small className={row.status.due ? `service-when is-${row.status.due}` : 'service-when'}>
            {serviceWhen(row.status, t, i18n.language)}
          </small>
        </Link>
        {open ? null : (
          <button
            type="button"
            className="btn btn-ghost service-row__done"
            aria-label={t('garage.service.doneLabel', { name })}
            onClick={() => setOpen(true)}
          >
            <Icon name="check" />
            {t('garage.service.done')}
          </button>
        )}
      </div>
      {share !== null ? (
        <span className={`service-bar ${tone}`} aria-hidden="true">
          <span style={{ width: `${Math.round(share * 100)}%` }} />
        </span>
      ) : null}
      {open ? (
        <DoneForm
          bike={bike}
          row={row}
          name={name}
          onCancel={() => setOpen(false)}
          onDone={onDone}
        />
      ) : null}
    </li>
  )
}

interface DoneFormProps {
  bike: Bike
  row: ServiceRow
  name: string
  onCancel: () => void
  onDone: () => void
}

/** Done today, at this odometer km (asked for when the item counts km; else optional). */
function DoneForm({ bike, row, name, onCancel, onDone }: DoneFormProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const ids = useId()
  const [text, setText] = useState(bike.odometerKm !== null ? String(bike.odometerKm) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<GarageErrorKey | 'odometer' | null>(null)
  const needsKm = row.intervalKm !== null

  async function save(event: FormEvent) {
    event.preventDefault()
    const km = wholeNumber(text)
    if (km === 'invalid' || (km !== null && km > ODOMETER_MAX) || (km === null && needsKm)) {
      setError('odometer')
      return
    }
    setError(null)
    setBusy(true)
    const result = await markServiceDone(bike.id, row.id, km, bike.odometerKm)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    toast(t('garage.service.doneSaved', { name }))
    onDone()
  }

  return (
    <form className="service-done" noValidate onSubmit={(event) => void save(event)}>
      <label className="profile-label" htmlFor={`${ids}-km`}>
        {t('garage.service.doneKm')}
      </label>
      <div className="field">
        <input
          id={`${ids}-km`}
          inputMode="numeric"
          autoComplete="off"
          aria-describedby={`${ids}-note`}
          aria-invalid={error === 'odometer' || undefined}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <span className="field__unit" aria-hidden="true">
          {t('garage.kmUnit')}
        </span>
      </div>
      <p className="profile-note" id={`${ids}-note`}>
        {needsKm ? t('garage.service.doneKmNote') : t('garage.service.doneKmOptional')}
      </p>
      <GarageMessage error={error} />
      <div className="service-done__actions">
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={onCancel}>
          {t('garage.service.doneCancel')}
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || !online}>
          {t('garage.service.doneSave')}
        </button>
      </div>
    </form>
  )
}
