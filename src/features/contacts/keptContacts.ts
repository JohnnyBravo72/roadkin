import type { ContactLanguage, EmergencyContact } from '../../lib/api/contacts'

/**
 * The contacts who can be reached, kept on this phone, so "Text my contacts" works without internet
 * (D76). Renewed whenever the app reads them, so someone who opted out goes; forgotten on sign-out.
 */
export interface KeptContact {
  name: string
  phone: string
  language: ContactLanguage
}

const KEY = 'roadkin.contacts'

export function keepContacts(contacts: readonly EmergencyContact[]): void {
  const reachable = contacts.flatMap(({ name, phone, language, optedOut }): KeptContact[] =>
    phone && !optedOut ? [{ name, phone, language }] : [],
  )
  try {
    if (reachable.length) localStorage.setItem(KEY, JSON.stringify(reachable))
    else localStorage.removeItem(KEY)
  } catch {
    // Storage is off: the contacts are there while the app can read them.
  }
}

export function keptContacts(): KeptContact[] {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '[]') as KeptContact[]
    return Array.isArray(kept) ? kept.filter(({ name, phone }) => Boolean(name && phone)) : []
  } catch {
    return []
  }
}

export function forgetContacts(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing kept.
  }
}
