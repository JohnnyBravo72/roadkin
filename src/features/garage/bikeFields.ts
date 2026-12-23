import type { BikeFields } from '../../lib/api/garage'
import type { BikeType } from './bikeTypes'

/** The limits the database checks (bikes, odometer_readings); the form says so first. */
export const MANUFACTURER_MAX = 40
export const MODEL_MAX = 80
export const CC_MIN = 49
export const CC_MAX = 3000
export const ODOMETER_MAX = 2_000_000

export type BikeFieldError = 'manufacturer' | 'model' | 'cc' | 'odometer'

export interface BikeFormValues {
  manufacturer: string
  model: string
  type: BikeType | null
  cc: string
  odometer: string
}

/** A whole number typed with spaces or dots as thousands separators ("12 480"), or null. */
export function wholeNumber(text: string): number | null | 'invalid' {
  const digits = text.replace(/[\s.,\u00a0\u202f]/g, '')
  if (digits === '') return null
  return /^\d{1,9}$/.test(digits) ? Number(digits) : 'invalid'
}

/** An engine size as Edit bike takes it: empty, or a whole number from 49 to 3000. */
export function readCc(text: string): number | null | 'invalid' {
  const cc = wholeNumber(text)
  return cc === 'invalid' || (cc !== null && (cc < CC_MIN || cc > CC_MAX)) ? 'invalid' : cc
}

/** Checks the form and gives what to save, or the first field that's wrong. */
export function readBikeForm(
  values: BikeFormValues,
):
  | { ok: true; fields: BikeFields; odometerKm: number | null }
  | { ok: false; error: BikeFieldError } {
  const manufacturer = values.manufacturer.trim().replace(/\s+/g, ' ')
  const model = values.model.trim().replace(/\s+/g, ' ')
  if (manufacturer.length > MANUFACTURER_MAX) return { ok: false, error: 'manufacturer' }
  if (model.length < 1 || model.length > MODEL_MAX) return { ok: false, error: 'model' }
  const cc = readCc(values.cc)
  if (cc === 'invalid') return { ok: false, error: 'cc' }
  const odometer = wholeNumber(values.odometer)
  if (odometer === 'invalid' || (odometer !== null && odometer > ODOMETER_MAX)) {
    return { ok: false, error: 'odometer' }
  }
  return {
    ok: true,
    fields: { manufacturer: manufacturer || null, model, type: values.type, cc },
    odometerKm: odometer,
  }
}
