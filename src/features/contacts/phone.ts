/** The shape the database takes: + and the country code, digits only (E.164). */
const E164 = /^\+[1-9][0-9]{6,14}$/

/**
 * A typed or pasted number as the database takes it, or null when it can't be one. Spaces, dashes
 * and brackets go; 00 is +; eight digits are a Latvian number.
 */
export function toPhone(text: string): string | null {
  let digits = text.replace(/[\s().\-–/]/g, '')
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`
  if (/^[2-9][0-9]{7}$/.test(digits)) digits = `+371${digits}`
  return E164.test(digits) ? digits : null
}

/** "+371 26 000 001": easier to check and to read out. Other countries stay as they are. */
export function showPhone(phone: string): string {
  const latvian = /^\+371([0-9]{2})([0-9]{3})([0-9]{3})$/.exec(phone)
  return latvian ? `+371 ${latvian[1]} ${latvian[2]} ${latvian[3]}` : phone
}
