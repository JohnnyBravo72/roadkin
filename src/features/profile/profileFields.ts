/**
 * Checks and tidying for the profile form, matching the database rules
 * (supabase/migrations/*_profiles.sql): a name of 1 to 60 characters, a motorcycle of 1 to 80,
 * a fuel range of 1 to 2000 km. Empty means "not set".
 */

export const NAME_MAX_LENGTH = 60
export const BIKE_MAX_LENGTH = 80
export const FUEL_RANGE_MIN_KM = 1
export const FUEL_RANGE_MAX_KM = 2000

// eslint-disable-next-line no-control-regex -- finding control characters is the point
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/g

/** Control characters become spaces, runs of spaces one space, no spaces at either end. */
export function tidyText(raw: string): string {
  return raw.replace(CONTROL_CHARACTERS, ' ').replace(/\s+/g, ' ').trim()
}

/** A name or motorcycle as stored: tidied, cut to its limit, or null when empty. */
export function textValue(raw: string, maxLength: number): string | null {
  const value = [...tidyText(raw)].slice(0, maxLength).join('').trim()
  return value || null
}

/** The fuel range in whole km, null when empty, or undefined when it isn't a valid range. */
export function fuelRangeValue(raw: string): number | null | undefined {
  const value = raw.trim()
  if (!value) return null
  if (!/^\d{1,4}$/.test(value)) return undefined
  const km = Number(value)
  return km >= FUEL_RANGE_MIN_KM && km <= FUEL_RANGE_MAX_KM ? km : undefined
}
