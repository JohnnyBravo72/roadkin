import { supabase } from '../supabase'
import { call, failure, type KinApiResult } from './kin'
import { TEXT_LANGUAGES } from './partners'
import type { Texts } from './quests'
import { insertWithSlug } from './slug'

/**
 * Badges (M11 task 1; supabase/migrations/*_badges.sql, docs/ARCHITECTURE.md §4). Admins with the
 * code keep the catalogue; the database awards badges, once each, and keeps what earns a published
 * badge and what it pays.
 */

export const BADGE_CATEGORIES = [
  'distance',
  'quests',
  'themes',
  'community',
  'garage',
  'season',
] as const
export type BadgeCategory = (typeof BADGE_CATEGORIES)[number]

/** What a badge may count: nothing for speed, km in a day, night riding, streaks or SOS (RK-150). */
export const BADGE_RULES = [
  'quests',
  'quest',
  'theme',
  'checkins',
  'km',
  'bikes',
  'service_items',
  'friends',
  'ride_outs_joined',
  'ride_outs_led',
  'groups',
  // Finishing an official challenge that names the badge (M11 task 3).
  'challenge',
] as const
export type BadgeRule = (typeof BADGE_RULES)[number]

/** The rules that may pay points: what the database checked. */
export const BADGE_PAID_RULES = ['quests', 'quest', 'theme', 'checkins', 'km'] as const

export const BADGE_TONES = ['sun', 'visor', 'moss', 'accent'] as const
export type BadgeTone = (typeof BADGE_TONES)[number]

export const BADGE_ICONS = [
  'trophy',
  'flag',
  'compass',
  'pin',
  'route',
  'moto',
  'wrench',
  'users',
  'groups',
  'sun',
  'wave',
  'view',
  'sunset',
  'flame',
  'globe',
  'cup',
] as const

export const BADGE_STATUSES = ['draft', 'published', 'retired'] as const
export type BadgeStatus = (typeof BADGE_STATUSES)[number]

export interface BadgeFields {
  category: BadgeCategory
  name: Texts
  how: Texts
  icon: string
  tone: BadgeTone
  rule: BadgeRule
  threshold: number
  questId: string | null
  themeId: string | null
  points: number
  /** A limited edition's first and last Riga day (yyyy-mm-dd), or null for both. */
  startsOn: string | null
  endsOn: string | null
  position: number
  status: BadgeStatus
  /** Published, but only the tester list and admins see it. */
  testersOnly: boolean
}

export interface Badge extends BadgeFields {
  id: string
  /** Its short address name (slug.ts); never shown. */
  slug: string
}

function texts(value: unknown): Texts {
  const record = (value ?? {}) as Record<string, unknown>
  return Object.fromEntries(
    TEXT_LANGUAGES.filter((lang) => typeof record[lang] === 'string').map((lang) => [
      lang,
      record[lang] as string,
    ]),
  )
}

const COLUMNS =
  'id, slug, category, name, how, icon, tone, rule, threshold, quest_id, theme_id, points, starts_on, ends_on, position, status, testers_only'

interface BadgeRow {
  id: string
  slug: string
  category: string
  name: unknown
  how: unknown
  icon: string
  tone: string
  rule: string
  threshold: number
  quest_id: string | null
  theme_id: string | null
  points: number
  starts_on: string | null
  ends_on: string | null
  position: number
  status: string
  testers_only: boolean
}

const toBadge = (row: BadgeRow): Badge => ({
  id: row.id,
  slug: row.slug,
  category: row.category as BadgeCategory,
  name: texts(row.name),
  how: texts(row.how),
  icon: row.icon,
  tone: row.tone as BadgeTone,
  rule: row.rule as BadgeRule,
  threshold: row.threshold,
  questId: row.quest_id,
  themeId: row.theme_id,
  points: row.points,
  startsOn: row.starts_on,
  endsOn: row.ends_on,
  position: row.position,
  status: row.status as BadgeStatus,
  testersOnly: row.testers_only === true,
})

const toRow = (fields: BadgeFields) => ({
  category: fields.category,
  name: fields.name,
  how: fields.how,
  icon: fields.icon,
  tone: fields.tone,
  rule: fields.rule,
  threshold: fields.rule === 'quest' ? 1 : fields.threshold,
  quest_id: fields.rule === 'quest' ? fields.questId : null,
  theme_id: fields.rule === 'theme' ? fields.themeId : null,
  points: fields.points,
  starts_on: fields.startsOn,
  ends_on: fields.endsOn,
  position: fields.position,
  status: fields.status,
  testers_only: fields.testersOnly,
})

/** Every badge, for Admin › Badges: limited editions by their days, then the rest in order. */
export async function adminBadges(): Promise<KinApiResult<Badge[]>> {
  const result = await call(() =>
    supabase().from('badges').select(COLUMNS).order('position').order('created_at'),
  )
  if (!result.ok) return result
  return { ok: true, value: ((result.value ?? []) as BadgeRow[]).map(toBadge) }
}

export async function adminBadge(id: string): Promise<KinApiResult<Badge | null>> {
  const result = await call(() =>
    supabase().from('badges').select(COLUMNS).eq('id', id).maybeSingle(),
  )
  if (!result.ok) return result
  return { ok: true, value: result.value ? toBadge(result.value as BadgeRow) : null }
}

/**
 * Adds a badge (id null), its short name made from its English name, or saves one. A change the
 * database keeps from a published badge (what earns it, what it pays) answers 'locked'.
 */
export async function saveBadge(
  id: string | null,
  fields: BadgeFields,
): Promise<KinApiResult<'saved' | 'locked'>> {
  const row = toRow(fields)
  const table = () => supabase().from('badges')
  try {
    const { error } = id
      ? await table().update(row).eq('id', id)
      : await insertWithSlug(
          fields.name.en ?? '',
          'badge',
          () => table().select('slug'),
          (slug) => table().insert({ slug, ...row }),
        )
    if (!error) return { ok: true, value: 'saved' }
    if ((error as { message?: string }).message === 'badge.locked')
      return { ok: true, value: 'locked' }
    return failure(error)
  } catch (error) {
    return failure(error)
  }
}

/** Deletes a draft. The database refuses any other ('locked'). */
export async function deleteBadge(id: string): Promise<KinApiResult<'deleted' | 'locked'>> {
  try {
    const { error } = await supabase().from('badges').delete().eq('id', id)
    if (!error) return { ok: true, value: 'deleted' }
    if ((error as { message?: string }).message === 'badge.locked') {
      return { ok: true, value: 'locked' }
    }
    return failure(error)
  } catch (error) {
    return failure(error)
  }
}

// ---------- the rider's own (Progress › Awards) ----------
export interface MyBadge {
  id: string
  slug: string
  category: BadgeCategory
  name: Texts
  how: Texts
  icon: string
  tone: BadgeTone
  rule: BadgeRule
  threshold: number
  points: number
  startsOn: string | null
  endsOn: string | null
  /** How far the rider is, at most the threshold; the threshold once earned. */
  progress: number
  earnedAt: string | null
  /** When the rider saw the "New badge" moment for it. */
  seenAt: string | null
}

/** Every published badge, and the retired ones the rider earned, in the catalogue's order. */
export async function myBadges(): Promise<KinApiResult<MyBadge[]>> {
  const result = await call(() => supabase().rpc('my_badges'))
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      id: row.id,
      slug: row.slug,
      category: row.category as BadgeCategory,
      name: texts(row.name),
      how: texts(row.how),
      icon: row.icon,
      tone: row.tone as BadgeTone,
      rule: row.rule as BadgeRule,
      threshold: row.threshold,
      points: row.points,
      startsOn: row.starts_on,
      endsOn: row.ends_on,
      progress: row.progress,
      earnedAt: row.earned_at,
      seenAt: row.seen_at,
    })),
  }
}

/** The "New badge" moment was shown. If this fails, it shows again next time. */
export async function markBadgesSeen(): Promise<KinApiResult<number>> {
  const result = await call(() => supabase().rpc('mark_badges_seen'))
  return result.ok ? { ok: true, value: result.value ?? 0 } : result
}
