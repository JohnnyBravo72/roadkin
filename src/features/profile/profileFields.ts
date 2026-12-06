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

/** An @handle has 3 to 20 characters; the field allows a typed @ in front. */
export const HANDLE_MAX_LENGTH = 21
/** How long a picked @handle stays before it can change again (set_handle()). */
export const HANDLE_CHANGE_DAYS = 30

const HANDLE_FORMAT = /^[a-z][a-z0-9_.]{1,18}[a-z0-9_]$/

/** An @handle as set_handle() reads it: trimmed, lower case, without leading @. */
export function handleValue(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, '')
}

/**
 * Whether set_handle() takes this handle's form: a–z first, then a–z, 0–9, _ or ., not ending
 * in a dot, no two dots in a row, 3 to 20 characters. (Reserved and taken ones it still refuses.)
 */
export function isHandleFormat(handle: string): boolean {
  return HANDLE_FORMAT.test(handle) && !handle.includes('..')
}

/**
 * When the rider may pick another @handle: null if now (a generated one changes at any time),
 * else the moment 30 days after the last pick.
 */
export function nextHandleChange(changedAt: string | null, now = Date.now()): Date | null {
  if (!changedAt) return null
  const next = Date.parse(changedAt) + HANDLE_CHANGE_DAYS * 24 * 60 * 60 * 1000
  return next > now ? new Date(next) : null
}

/** The fuel range in whole km, null when empty, or undefined when it isn't a valid range. */
export function fuelRangeValue(raw: string): number | null | undefined {
  const value = raw.trim()
  if (!value) return null
  if (!/^\d{1,4}$/.test(value)) return undefined
  const km = Number(value)
  return km >= FUEL_RANGE_MIN_KM && km <= FUEL_RANGE_MAX_KM ? km : undefined
}
