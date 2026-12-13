/**
 * Kin invite codes (RK-155): 8 characters, shown as K7QM-4XPA. The characters a code may
 * contain (no 0, 1, I, L, O), as private.kin_code_alphabet() in supabase/migrations/*_kin_links.sql.
 * Since 11 Dec 2026 the database makes new codes without S, B and Z too (they look like 5, 8, 2;
 * *_kin_code_look_alikes.sql), and opens a new code typed with S, B or Z for 5, 8 or 2. The
 * database decides whether a code works.
 */

export const KIN_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
export const KIN_CODE_LENGTH = 8

const SHAPE = new RegExp(`^[${KIN_CODE_ALPHABET}]{${KIN_CODE_LENGTH}}$`)

/** What a rider typed or pasted ("k7qm-4xpa", "K7QM 4XPA") as a bare code, upper case. */
export function normalizeKinCode(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
}

/** Whether a (normalized) code could be a code at all, before asking the database. */
export function isKinCodeShape(code: string): boolean {
  return SHAPE.test(code)
}

/** K7QM4XPA → K7QM-4XPA (easier to read aloud and type). */
export function formatKinCode(code: string): string {
  const bare = normalizeKinCode(code)
  return bare.length === KIN_CODE_LENGTH ? `${bare.slice(0, 4)}-${bare.slice(4)}` : bare
}

/** The fragment parameter of an invite link: /roadkin/#kin=<code>. */
export const KIN_LINK_PARAM = 'kin'

/**
 * The link to share: the app's root page with the code after #. The root answers HTTP 200 on
 * GitHub Pages (a deep link would come from 404.html with status 404, and link previews may
 * fail), and the fragment never leaves the browser, so the code doesn't reach GitHub's servers
 * or the bots that fetch links for previews. `appRoot` is the app's address ending in a slash.
 */
export function kinInviteLink(code: string, appRoot: string): string {
  return `${appRoot}#${KIN_LINK_PARAM}=${normalizeKinCode(code)}`
}

/** The code in an address's fragment (#kin=…), normalized, or null. */
export function kinCodeFromHash(hash: string): string | null {
  const value = new URLSearchParams(hash.replace(/^#/, '')).get(KIN_LINK_PARAM)
  if (value === null) return null
  const code = normalizeKinCode(value)
  return code === '' ? null : code
}
