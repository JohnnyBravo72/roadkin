import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'

/**
 * Emergency contacts (RK-089, D76; supabase/migrations/*_emergency_contacts.sql). Other people's
 * data: only the rider who added them reads it, and it is used only for SOS.
 */
export type ContactLanguage = 'en' | 'lv' | 'ru'

export interface EmergencyContact {
  id: string
  name: string
  /** Null once they have opted out: the database erased it. */
  phone: string | null
  language: ContactLanguage
  /** In the link with which they can opt out. */
  token: string
  /** The rider has opened the text that tells them. */
  noticeOpened: boolean
  optedOut: boolean
}

export type AddContactResult = 'added' | 'already' | 'optedOut' | 'full'

const RESULTS: Record<string, AddContactResult | undefined> = {
  added: 'added',
  already: 'already',
  opted_out: 'optedOut',
  full: 'full',
}

const languageOf = (code: string): ContactLanguage => (code === 'en' || code === 'ru' ? code : 'lv')

/** The rider's contacts, in the order they added them. */
export async function myContacts(): Promise<KinApiResult<EmergencyContact[]>> {
  const result = await call(() =>
    supabase()
      .from('emergency_contacts')
      .select('id, name, phone, language, token, notice_opened_at, opted_out_at')
      .order('created_at')
      .order('id'),
  )
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      language: languageOf(row.language),
      token: row.token,
      noticeOpened: row.notice_opened_at !== null,
      optedOut: row.opted_out_at !== null,
    })),
  }
}

export async function addContact(
  name: string,
  phone: string,
  language: ContactLanguage,
): Promise<KinApiResult<AddContactResult>> {
  const result = await call(() =>
    supabase().rpc('add_emergency_contact', { name, phone, language }),
  )
  if (!result.ok) return result
  const answer = RESULTS[result.value?.[0]?.result ?? '']
  return answer ? { ok: true, value: answer } : { ok: false, error: 'unknown' }
}

export async function removeContact(contact: string): Promise<boolean> {
  return (await call(() => supabase().rpc('remove_emergency_contact', { contact }))).ok
}

export async function contactNoticeOpened(contact: string): Promise<boolean> {
  return (await call(() => supabase().rpc('contact_notice_opened', { contact }))).ok
}

/** What the opt-out link leads to, for someone without an account. Null: nowhere (any more). */
export interface ContactNotice {
  riderName: string | null
  optedOut: boolean
}

export async function contactNotice(token: string): Promise<KinApiResult<ContactNotice | null>> {
  const result = await call(() => supabase().rpc('contact_notice', { contact_token: token }))
  if (!result.ok) return result
  const row = result.value?.[0]
  return {
    ok: true,
    value: row ? { riderName: row.rider_name || null, optedOut: row.opted_out } : null,
  }
}

export async function optOutAsContact(token: string): Promise<boolean> {
  const result = await call(() => supabase().rpc('opt_out_as_contact', { contact_token: token }))
  return result.ok && result.value === true
}

export async function takeBackOptOut(token: string): Promise<boolean> {
  return (await call(() => supabase().rpc('take_back_opt_out', { contact_token: token }))).ok
}
