/**
 * Plus Codes (Open Location Code, https://github.com/google/open-location-code): a short code for a
 * place, which emergency services and map apps can look up. Ten digits are a square of about
 * 14 × 8 m in Latvia. Worked out on the phone, from the position alone.
 */
const DIGITS = '23456789CFGHJMPQRVWX'
/** Ten digits divide a degree into 8000 steps, each way. */
const STEPS = 8000
const SEPARATOR_AT = 8

export function plusCode(lat: number, lng: number): string {
  // The north pole belongs to the last row; the longitude goes round.
  const row = Math.min(stepsOf(Math.max(lat, -90) + 90), 180 * STEPS - 1)
  const column = ((stepsOf(lng + 180) % (360 * STEPS)) + 360 * STEPS) % (360 * STEPS)

  let code = ''
  for (let pair = 4; pair >= 0; pair -= 1) {
    const place = 20 ** pair
    code += DIGITS[Math.floor(row / place) % 20] + DIGITS[Math.floor(column / place) % 20]
  }
  return `${code.slice(0, SEPARATOR_AT)}+${code.slice(SEPARATOR_AT)}`
}

/** Whole steps, rounded first so that 8.1 × 8000 isn't 64799.999…. */
function stepsOf(degrees: number): number {
  return Math.floor(Math.round(degrees * STEPS * 1e6) / 1e6)
}
