import { DAYS, type OpeningHours, type PartnerPlaceFields } from '../../../lib/api/partners'

/**
 * A partner's place before it is saved, as the database would say (partners.sql): an address, a
 * point in the Baltics, and opening hours as one open–close pair a day.
 */
export type PlaceFieldError = 'address' | 'point' | 'outside' | 'hours'

export const ADDRESS_MAX = 200

/** One day in the form: both empty (closed), or opening and closing times. */
export type DayHours = { opens: string; closes: string }
export type HoursForm = Record<(typeof DAYS)[number], DayHours>

export function emptyHours(): HoursForm {
  return Object.fromEntries(DAYS.map((day) => [day, { opens: '', closes: '' }])) as HoursForm
}

/** The form's days from saved hours: the first pair of each day. */
export function hoursForm(hours: OpeningHours | null): HoursForm {
  const form = emptyHours()
  for (const day of DAYS) {
    const pair = hours?.[day]?.[0]
    if (pair) form[day] = { opens: pair[0], closes: pair[1] === '24:00' ? '00:00' : pair[1] }
  }
  return form
}

/** Saved hours from the form; null when every day is empty. 00:00 to close means midnight. */
export function readHours(form: HoursForm): OpeningHours | null | 'invalid' {
  const hours: OpeningHours = {}
  for (const day of DAYS) {
    const { opens, closes } = form[day]
    if (!opens && !closes) continue
    if (!opens || !closes) return 'invalid'
    const close = closes === '00:00' ? '24:00' : closes
    if (opens >= close) return 'invalid'
    hours[day] = [[opens, close]]
  }
  return Object.keys(hours).length ? hours : null
}

/** The first thing wrong with a place (address tidied first), or null. */
export function placeError(
  fields: Omit<PartnerPlaceFields, 'lat' | 'lng' | 'openingHours'> & {
    point: { lat: number; lng: number } | null
    hours: OpeningHours | null | 'invalid'
  },
): PlaceFieldError | null {
  if (fields.address.length < 1 || fields.address.length > ADDRESS_MAX) return 'address'
  if (!fields.point) return 'point'
  const { lat, lng } = fields.point
  if (lat < 53.5 || lat > 60 || lng < 20 || lng > 28.5) return 'outside'
  if (fields.hours === 'invalid') return 'hours'
  return null
}
