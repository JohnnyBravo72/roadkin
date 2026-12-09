import type { ServiceFields, ServiceKind } from '../../lib/api/service'
import { ODOMETER_MAX, wholeNumber } from './bikeFields'

/** The limits the database checks (bike_service_items); the form says so first. */
export const SERVICE_NAME_MAX = 40
export const INTERVAL_KM_MIN = 200
export const INTERVAL_KM_MAX = 50_000
export const INTERVAL_MONTHS_MIN = 1
export const INTERVAL_MONTHS_MAX = 48

export type ServiceFieldError =
  'name' | 'intervalKm' | 'intervalMonths' | 'interval' | 'lastDoneOn' | 'lastDoneKm'

export interface ServiceFormValues {
  kind: ServiceKind
  name: string
  intervalKm: string
  intervalMonths: string
  /** YYYY-MM-DD from a date field, or empty. */
  lastDoneOn: string
  lastDoneKm: string
}

/** Checks the form and gives what to save, or the first field that's wrong. */
export function readServiceForm(
  values: ServiceFormValues,
  today: string,
): { ok: true; fields: ServiceFields } | { ok: false; error: ServiceFieldError } {
  const name = values.name.trim().replace(/\s+/g, ' ')
  if (values.kind === 'other' && (name.length < 1 || name.length > SERVICE_NAME_MAX)) {
    return { ok: false, error: 'name' }
  }
  const intervalKm = wholeNumber(values.intervalKm)
  if (
    intervalKm === 'invalid' ||
    (intervalKm !== null && (intervalKm < INTERVAL_KM_MIN || intervalKm > INTERVAL_KM_MAX))
  ) {
    return { ok: false, error: 'intervalKm' }
  }
  const intervalMonths = wholeNumber(values.intervalMonths)
  if (
    intervalMonths === 'invalid' ||
    (intervalMonths !== null &&
      (intervalMonths < INTERVAL_MONTHS_MIN || intervalMonths > INTERVAL_MONTHS_MAX))
  ) {
    return { ok: false, error: 'intervalMonths' }
  }
  if (intervalKm === null && intervalMonths === null) return { ok: false, error: 'interval' }
  const lastDoneOn = values.lastDoneOn.trim()
  // Date fields give YYYY-MM-DD, which compares as text; a day after today hasn't happened.
  if (lastDoneOn && (!/^\d{4}-\d{2}-\d{2}$/.test(lastDoneOn) || lastDoneOn > today)) {
    return { ok: false, error: 'lastDoneOn' }
  }
  const lastDoneKm = wholeNumber(values.lastDoneKm)
  if (lastDoneKm === 'invalid' || (lastDoneKm !== null && lastDoneKm > ODOMETER_MAX)) {
    return { ok: false, error: 'lastDoneKm' }
  }
  return {
    ok: true,
    fields: {
      kind: values.kind,
      name: values.kind === 'other' ? name : null,
      intervalKm,
      intervalMonths,
      lastDoneOn: lastDoneOn || null,
      lastDoneKm,
    },
  }
}
