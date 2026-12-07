import { KIN_CODE_ALPHABET, normalizeKinCode } from './kinCode'

/**
 * A rider's personal link and QR (RK-159, decision S): the app's root page with an unguessable
 * token after #, /roadkin/#rider=<token>. Like an invite's code it sits in the fragment, so it
 * never leaves the browser in an address. The same length and alphabet as the database's tokens
 * (supabase/migrations/*_kin_requests.sql), which decides whose link it is and whether it works.
 */
export const RIDER_LINK_PARAM = 'rider'
export const RIDER_TOKEN_LENGTH = 16

const SHAPE = new RegExp(`^[${KIN_CODE_ALPHABET}]{${RIDER_TOKEN_LENGTH}}$`)

export function riderLink(token: string, appRoot: string): string {
  return `${appRoot}#${RIDER_LINK_PARAM}=${token}`
}

/**
 * What an address's fragment (#rider=…) holds, normalized, or null without one. Not checked for
 * shape: an opened link that can't work still gets an answer ("isn't available").
 */
export function riderTokenFromHash(hash: string): string | null {
  const value = new URLSearchParams(hash.replace(/^#/, '')).get(RIDER_LINK_PARAM)
  if (value === null) return null
  return normalizeKinCode(value) || null
}

/**
 * The token in a scanned QR, or null unless it is a rider's link of this very app. Whatever else
 * a QR says (another site, a payment, a phone number) is never opened or acted on.
 */
export function riderTokenFromScan(text: string, appRoot: string): string | null {
  let url: URL
  try {
    url = new URL(text.trim())
  } catch {
    return null
  }
  const root = new URL(appRoot)
  if (url.origin !== root.origin) return null
  if (url.pathname !== root.pathname && `${url.pathname}/` !== root.pathname) return null
  const token = riderTokenFromHash(url.hash)
  return token !== null && SHAPE.test(token) ? token : null
}

/** Location state that carries a token to a rider's screen, so it never sits in the address. */
export interface FoundWithState {
  foundWith?: string
}

export function foundWithFrom(state: unknown): string | undefined {
  if (typeof state !== 'object' || state === null) return undefined
  const { foundWith } = state as Record<string, unknown>
  return typeof foundWith === 'string' ? foundWith : undefined
}
