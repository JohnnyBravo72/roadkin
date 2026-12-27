import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'

/**
 * Partners in the database (M9 task 1, RK-189; supabase/migrations/*_partners.sql). Admins with
 * the code read and write every partner; others read published ones. The database checks
 * everything again; partnerFields.ts says what is wrong before saving.
 */
export const PARTNER_STATUSES = ['draft', 'published', 'hidden'] as const
export type PartnerStatus = (typeof PARTNER_STATUSES)[number]

/** The languages a partner may say are spoken there (two-letter codes, as the database allows). */
export const PARTNER_LANGUAGES = ['lv', 'en', 'ru', 'de', 'lt', 'et', 'fi', 'pl'] as const

export const TEXT_LANGUAGES = ['en', 'lv', 'ru'] as const
export type TextLanguage = (typeof TEXT_LANGUAGES)[number]
export type PartnerTexts = Partial<Record<TextLanguage, string>>

export interface PartnerFields {
  /** A category's slug (categories.ts). */
  category: string
  name: string
  description: PartnerTexts
  website: string | null
  phone: string | null
  email: string | null
  languages: string[]
  status: PartnerStatus
  /** Riders see "Sponsored" on it (D88); it changes no order. */
  sponsored: boolean
}

/** Photos on a partner's page, at most (D87). */
export const PARTNER_PHOTOS = 6

export interface Partner extends PartnerFields {
  id: string
  /** In the public bucket partner-media (partnerLogoUrl); null without a logo. */
  logoPath: string | null
  /** The page's cover and its photos, in the same bucket (D87). */
  coverPath: string | null
  photoPaths: string[]
  updatedAt: string
}

const COLUMNS =
  'id, category, name, description, logo_path, website, phone, email, languages, status, updated_at, cover_path, photo_paths, sponsored'

interface PartnerRow {
  id: string
  category: string
  name: string
  description: unknown
  logo_path: string | null
  website: string | null
  phone: string | null
  email: string | null
  languages: string[]
  status: string
  updated_at: string
  cover_path: string | null
  photo_paths: string[] | null
  sponsored: boolean
}

function toPartner(row: PartnerRow): Partner {
  const texts = (row.description ?? {}) as Record<string, unknown>
  return {
    id: row.id,
    category: row.category,
    name: row.name,
    description: Object.fromEntries(
      TEXT_LANGUAGES.filter((lang) => typeof texts[lang] === 'string').map((lang) => [
        lang,
        texts[lang] as string,
      ]),
    ),
    logoPath: row.logo_path,
    website: row.website,
    phone: row.phone,
    email: row.email,
    languages: row.languages ?? [],
    status: row.status as PartnerStatus,
    updatedAt: row.updated_at,
    coverPath: row.cover_path ?? null,
    photoPaths: row.photo_paths ?? [],
    sponsored: row.sponsored === true,
  }
}

/** Every partner, for the admin area, by name. */
export async function adminPartners(): Promise<KinApiResult<Partner[]>> {
  const result = await call(() => supabase().from('partners').select(COLUMNS).order('name'))
  if (!result.ok) return result
  return { ok: true, value: ((result.value ?? []) as PartnerRow[]).map(toPartner) }
}

/** One partner, or null when there is none (or it can't be read). */
export async function adminPartner(id: string): Promise<KinApiResult<Partner | null>> {
  const result = await call(() =>
    supabase().from('partners').select(COLUMNS).eq('id', id).maybeSingle(),
  )
  if (!result.ok) return result
  return { ok: true, value: result.value ? toPartner(result.value as PartnerRow) : null }
}

/** Adds a partner (id null) or saves one; answers its id. */
export async function savePartner(
  id: string | null,
  fields: PartnerFields,
): Promise<KinApiResult<string>> {
  const row = { ...fields }
  const result = id
    ? await call(() => supabase().from('partners').update(row).eq('id', id).select('id').single())
    : await call(() => supabase().from('partners').insert(row).select('id').single())
  if (!result.ok) return result
  const saved = result.value as { id: string } | null
  return saved ? { ok: true, value: saved.id } : { ok: false, error: 'unknown' }
}

const MEDIA = 'partner-media'

/** Deletes a partner, then its pictures. */
export async function deletePartner(partner: Partner): Promise<KinApiResult<null>> {
  const result = await call(() => supabase().from('partners').delete().eq('id', partner.id))
  if (!result.ok) return result
  const files = [partner.logoPath, partner.coverPath, ...partner.photoPaths].filter(
    (path): path is string => path !== null,
  )
  if (files.length) await call(() => supabase().storage.from(MEDIA).remove(files))
  return { ok: true, value: null }
}

/** A logo's public address (the bucket is public: anyone may show it). */
export function partnerLogoUrl(path: string): string {
  return supabase().storage.from(MEDIA).getPublicUrl(path).data.publicUrl
}

/**
 * Puts up a new logo or cover (already re-encoded on the phone: no metadata), or with null takes it
 * away; the old file goes once the partner points elsewhere. Answers the new path.
 */
async function setPartnerImage(
  column: 'logo_path' | 'cover_path',
  partnerId: string,
  image: { blob: Blob; extension: string } | null,
  oldPath: string | null,
): Promise<KinApiResult<string | null>> {
  const storage = () => supabase().storage.from(MEDIA)
  const path = image ? `partners/${partnerId}/${Date.now()}.${image.extension}` : null
  if (image && path) {
    const uploaded = await call(() =>
      storage().upload(path, image.blob, { contentType: image.blob.type, upsert: false }),
    )
    if (!uploaded.ok) return uploaded
  }
  const saved = await call(() =>
    supabase()
      .from('partners')
      .update(column === 'logo_path' ? { logo_path: path } : { cover_path: path })
      .eq('id', partnerId),
  )
  if (!saved.ok) {
    if (path) await call(() => storage().remove([path]))
    return saved
  }
  if (oldPath) await call(() => storage().remove([oldPath]))
  return { ok: true, value: path }
}

type NewImage = { blob: Blob; extension: string }

export const setPartnerLogo = (id: string, image: NewImage | null, oldPath: string | null) =>
  setPartnerImage('logo_path', id, image, oldPath)

export const setPartnerCover = (id: string, image: NewImage | null, oldPath: string | null) =>
  setPartnerImage('cover_path', id, image, oldPath)

/** Adds a photo after the others; answers them all. The database keeps it to six. */
export async function addPartnerPhoto(
  id: string,
  image: NewImage,
  paths: string[],
): Promise<KinApiResult<string[]>> {
  const storage = () => supabase().storage.from(MEDIA)
  const path = `partners/${id}/${Date.now()}.${image.extension}`
  const uploaded = await call(() =>
    storage().upload(path, image.blob, { contentType: image.blob.type, upsert: false }),
  )
  if (!uploaded.ok) return uploaded
  const next = [...paths, path]
  const saved = await call(() =>
    supabase().from('partners').update({ photo_paths: next }).eq('id', id),
  )
  if (saved.ok) return { ok: true, value: next }
  await call(() => storage().remove([path]))
  return saved
}

/** Takes a photo off the page, then deletes its file; answers the rest. */
export async function removePartnerPhoto(
  id: string,
  path: string,
  paths: string[],
): Promise<KinApiResult<string[]>> {
  const next = paths.filter((one) => one !== path)
  const saved = await call(() =>
    supabase().from('partners').update({ photo_paths: next }).eq('id', id),
  )
  if (!saved.ok) return saved
  await call(() => supabase().storage.from(MEDIA).remove([path]))
  return { ok: true, value: next }
}

// ---------- places ----------
export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type Day = (typeof DAYS)[number]
/** Open–close pairs as HH:MM a day (up to three); a day left out is closed. */
export type OpeningHours = Partial<Record<Day, [string, string][]>>

export interface PartnerPlaceFields {
  /** The place's own name, when the partner has several. */
  name: PartnerTexts
  address: string
  lat: number
  lng: number
  openingHours: OpeningHours | null
}

export interface PartnerPlace extends PartnerPlaceFields {
  id: string
  partnerId: string
}

// lat and lng are computed fields (supabase/migrations/*_partner_place_points.sql).
const PLACE_COLUMNS: string = 'id, partner_id, name, address, lat, lng, opening_hours'

interface PlaceRow {
  id: string
  partner_id: string
  name: unknown
  address: string
  lat: number
  lng: number
  opening_hours: unknown
}

export function partnerTexts(value: unknown): PartnerTexts {
  const record = (value ?? {}) as Record<string, unknown>
  return Object.fromEntries(
    TEXT_LANGUAGES.filter((lang) => typeof record[lang] === 'string').map((lang) => [
      lang,
      record[lang] as string,
    ]),
  )
}

function toPlace(row: PlaceRow): PartnerPlace {
  return {
    id: row.id,
    partnerId: row.partner_id,
    name: partnerTexts(row.name),
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    openingHours: (row.opening_hours as OpeningHours | null) ?? null,
  }
}

/** A partner's places, oldest first. */
export async function adminPartnerPlaces(partnerId: string): Promise<KinApiResult<PartnerPlace[]>> {
  const result = await call(() =>
    supabase()
      .from('partner_locations')
      .select(PLACE_COLUMNS)
      .eq('partner_id', partnerId)
      .order('created_at'),
  )
  if (!result.ok) return result
  return { ok: true, value: ((result.value ?? []) as unknown as PlaceRow[]).map(toPlace) }
}

export async function adminPartnerPlace(id: string): Promise<KinApiResult<PartnerPlace | null>> {
  const result = await call(() =>
    supabase().from('partner_locations').select(PLACE_COLUMNS).eq('id', id).maybeSingle(),
  )
  if (!result.ok) return result
  return { ok: true, value: result.value ? toPlace(result.value as unknown as PlaceRow) : null }
}

/** Adds a place (id null) or saves one. The point goes as text the database reads as geography. */
export async function savePartnerPlace(
  id: string | null,
  partnerId: string,
  fields: PartnerPlaceFields,
): Promise<KinApiResult<null>> {
  const row = {
    partner_id: partnerId,
    name: Object.keys(fields.name).length ? fields.name : null,
    address: fields.address,
    location: `SRID=4326;POINT(${fields.lng} ${fields.lat})`,
    opening_hours: fields.openingHours,
  }
  const result = id
    ? await call(() => supabase().from('partner_locations').update(row).eq('id', id))
    : await call(() => supabase().from('partner_locations').insert(row))
  return result.ok ? { ok: true, value: null } : result
}

export async function deletePartnerPlace(id: string): Promise<KinApiResult<null>> {
  const result = await call(() => supabase().from('partner_locations').delete().eq('id', id))
  return result.ok ? { ok: true, value: null } : result
}

// ---------- Pitstop (M12 task 2) ----------
/** A published partner with its places, as Pitstop shows it. */
export interface PitstopPartner extends Partner {
  places: PartnerPlace[]
}

type PitstopRow = PartnerRow & { partner_locations: PlaceRow[] | null }

const PITSTOP_COLUMNS: string = `${COLUMNS}, partner_locations(${PLACE_COLUMNS})`

function toPitstopPartner(row: PitstopRow): PitstopPartner {
  return { ...toPartner(row), places: (row.partner_locations ?? []).map(toPlace) }
}

/**
 * Published partners with their places, by name: for everyone, a visitor too (D32). The table's
 * rules also let an admin read drafts, so Pitstop asks for published ones itself.
 */
export async function pitstopPartners(): Promise<KinApiResult<PitstopPartner[]>> {
  const result = await call(() =>
    supabase().from('partners').select(PITSTOP_COLUMNS).eq('status', 'published').order('name'),
  )
  if (!result.ok) return result
  return {
    ok: true,
    value: ((result.value ?? []) as unknown as PitstopRow[]).map(toPitstopPartner),
  }
}

/** One published partner with its places, or null. */
export async function pitstopPartner(id: string): Promise<KinApiResult<PitstopPartner | null>> {
  const result = await call(() =>
    supabase()
      .from('partners')
      .select(PITSTOP_COLUMNS)
      .eq('id', id)
      .eq('status', 'published')
      .maybeSingle(),
  )
  if (!result.ok) return result
  return {
    ok: true,
    value: result.value ? toPitstopPartner(result.value as unknown as PitstopRow) : null,
  }
}
