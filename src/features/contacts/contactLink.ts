import type { ContactLanguage } from '../../lib/api/contacts'
import { normalizeKinCode } from '../kin/kinCode'

/**
 * The link in the text to an emergency contact (D76): the app's root page with the contact's token
 * and language after #, /roadkin/#contact=<token>&lang=lv. In the fragment, so it never reaches a server in an address.
 * It opens a page of its own, without an account.
 */
export const CONTACT_LINK_PARAM = 'contact'

export function contactLink(token: string, language: ContactLanguage, appRoot: string): string {
  return `${appRoot}#${CONTACT_LINK_PARAM}=${token}&lang=${language}`
}

export interface OpenedContactLink {
  token: string
  language: ContactLanguage | null
}

const KEY = 'roadkin.contactLink'

/**
 * Runs once at start-up, before the router and supabase-js read the address: an opened contact link
 * becomes its page, and the token leaves the address, so it isn't left in history or a screenshot.
 * sessionStorage: it ends with the tab. `base` is the app's base path ('/roadkin/' on Pages).
 */
export function takeContactLinkFromAddress(base: string): boolean {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const token = normalizeKinCode(params.get(CONTACT_LINK_PARAM) ?? '')
  if (!token) return false
  const lang = params.get('lang')
  const language = lang === 'en' || lang === 'lv' || lang === 'ru' ? lang : null
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ token, language } satisfies OpenedContactLink))
  } catch {
    return false
  }
  window.history.replaceState(window.history.state, '', `${base.replace(/\/$/, '')}/contact`)
  return true
}

export function openedContactLink(): OpenedContactLink | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as OpenedContactLink | null
  } catch {
    return null
  }
}
