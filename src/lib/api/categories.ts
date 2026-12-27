import { supabase } from '../supabase'
import { call, failure, type KinApiResult } from './kin'
import { partnerTexts, type PartnerTexts } from './partners'
import type { PlaceKind } from './places'

/**
 * Pitstop's categories (D86; supabase/migrations/*_partner_categories.sql): riders read the ones
 * shown, admins with the code read and write all. A category's slug is its address and what its
 * partners carry, so it never changes.
 */
export interface Category {
  slug: string
  name: PartnerTexts
  icon: string
  /** In the public bucket partner-media; null without a cover. */
  coverPath: string | null
  position: number
  hidden: boolean
  /** The OpenStreetMap file that fills it while it has no partners (D58). */
  osmKind: PlaceKind | null
}

export interface CategoryFields {
  name: PartnerTexts
  icon: string
  hidden: boolean
}

export const CATEGORY_ICONS = [
  'cup',
  'moon',
  'helmet',
  'user',
  'ticket',
  'moto',
  'wrench',
  'phone',
  'fuel',
  'camera',
  'flag',
  'globe',
  'users',
  'cal',
  'info',
] as const

/** The breakdown help lists these two (RK-005), so they can be hidden but never deleted. */
export const KEPT_CATEGORIES = ['tow', 'service']

const COLUMNS = 'slug, name, icon, cover_path, position, hidden, osm_kind'

interface Row {
  slug: string
  name: unknown
  icon: string
  cover_path: string | null
  position: number
  hidden: boolean
  osm_kind: string | null
}

const toCategory = (row: Row): Category => ({
  slug: row.slug,
  name: partnerTexts(row.name),
  icon: row.icon,
  coverPath: row.cover_path,
  position: row.position,
  hidden: row.hidden,
  osmKind: row.osm_kind as PlaceKind | null,
})

/** Every category in its order; hidden ones too for an admin. */
export async function allCategories(): Promise<KinApiResult<Category[]>> {
  const result = await call(() =>
    supabase().from('partner_categories').select(COLUMNS).order('position'),
  )
  if (!result.ok) return result
  return { ok: true, value: ((result.value ?? []) as Row[]).map(toCategory) }
}

/** The categories Pitstop shows. An admin may read hidden ones too, so this asks for the rest. */
export async function shownCategories(): Promise<KinApiResult<Category[]>> {
  const result = await call(() =>
    supabase().from('partner_categories').select(COLUMNS).eq('hidden', false).order('position'),
  )
  if (!result.ok) return result
  return { ok: true, value: ((result.value ?? []) as Row[]).map(toCategory) }
}

/** "Tyres & more" → "tyres-more"; a number after it when that address is taken. */
export function categorySlug(name: string, taken: string[]): string {
  const base =
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 36)
      .replace(/^-+|-+$/g, '') || 'category'
  let slug = base
  for (let n = 2; taken.includes(slug); n += 1) slug = `${base}-${n}`
  return slug
}

/** Adds a category at the end, with an address made from its English name; answers the address. */
export async function addCategory(
  fields: CategoryFields,
  others: Category[],
): Promise<KinApiResult<string>> {
  const slug = categorySlug(
    fields.name.en ?? '',
    others.map((other) => other.slug),
  )
  const position = Math.max(0, ...others.map((other) => other.position)) + 1
  const result = await call(() =>
    supabase()
      .from('partner_categories')
      .insert({ slug, position, ...fields }),
  )
  return result.ok ? { ok: true, value: slug } : result
}

export async function saveCategory(
  slug: string,
  fields: CategoryFields,
): Promise<KinApiResult<null>> {
  const row = { name: fields.name, icon: fields.icon, hidden: fields.hidden }
  const result = await call(() =>
    supabase().from('partner_categories').update(row).eq('slug', slug),
  )
  return result.ok ? { ok: true, value: null } : result
}

/** Deletes a category; with partners, drafts too, the database refuses: 'hasPartners'. */
export async function deleteCategory(
  slug: string,
): Promise<KinApiResult<'deleted' | 'hasPartners'>> {
  try {
    const { error } = await supabase().from('partner_categories').delete().eq('slug', slug)
    if (!error) return { ok: true, value: 'deleted' }
    if ((error as { code?: string }).code === '23503') return { ok: true, value: 'hasPartners' }
    return failure(error)
  } catch (error) {
    return failure(error)
  }
}

/** Swaps a category with the one before (up) or after. */
export async function moveCategory(slug: string, up: boolean): Promise<KinApiResult<null>> {
  const result = await call(() => supabase().rpc('move_partner_category', { category: slug, up }))
  return result.ok ? { ok: true, value: null } : result
}

/** Puts up a category's cover, or with null takes it away; the old file goes after. */
export async function setCategoryCover(
  slug: string,
  image: { blob: Blob; extension: string } | null,
  oldPath: string | null,
): Promise<KinApiResult<string | null>> {
  const storage = () => supabase().storage.from('partner-media')
  const path = image ? `categories/${slug}/${Date.now()}.${image.extension}` : null
  if (image && path) {
    const uploaded = await call(() =>
      storage().upload(path, image.blob, { contentType: image.blob.type, upsert: false }),
    )
    if (!uploaded.ok) return uploaded
  }
  const saved = await call(() =>
    supabase().from('partner_categories').update({ cover_path: path }).eq('slug', slug),
  )
  if (!saved.ok) {
    if (path) await call(() => storage().remove([path]))
    return saved
  }
  if (oldPath) await call(() => storage().remove([oldPath]))
  return { ok: true, value: path }
}
