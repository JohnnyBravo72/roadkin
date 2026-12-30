import { supabase } from '../supabase'
import type { BadgeTone } from './badges'
import { call, failure, type KinApiResult } from './kin'
import { TEXT_LANGUAGES } from './partners'
import type { Texts } from './quests'
import { insertWithSlug } from './slug'

/**
 * Official and monthly challenges (M11 task 3; supabase/migrations/*_official_challenges.sql).
 * Admins with the code keep the catalogue; riders join on its days and see only their own
 * progress. The database keeps a published challenge's goal, days, points and badge.
 */

export const OFFICIAL_GOALS = ['quests_in_theme', 'quests', 'checkpoints', 'km'] as const
export type OfficialGoal = (typeof OFFICIAL_GOALS)[number]
export const OFFICIAL_STATUSES = ['draft', 'published', 'retired'] as const
export type OfficialStatus = (typeof OFFICIAL_STATUSES)[number]

export interface OfficialFields {
  title: Texts
  summary: Texts
  goal: OfficialGoal
  goalValue: number
  themeId: string | null
  partnerId: string | null
  badgeId: string | null
  points: number
  /** Riga days, yyyy-mm-dd. */
  startsOn: string
  endsOn: string
  status: OfficialStatus
  /** Published, but only the tester list and admins see it. */
  testersOnly: boolean
}

export interface OfficialChallenge extends OfficialFields {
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
  'id, slug, title, summary, goal, goal_value, theme_id, partner_id, badge_id, points, starts_on, ends_on, status, testers_only'

interface Row {
  id: string
  slug: string
  title: unknown
  summary: unknown
  goal: string
  goal_value: number
  theme_id: string | null
  partner_id: string | null
  badge_id: string | null
  points: number
  starts_on: string
  ends_on: string
  status: string
  testers_only: boolean
}

const fromRow = (row: Row): OfficialChallenge => ({
  id: row.id,
  slug: row.slug,
  title: texts(row.title),
  summary: texts(row.summary),
  goal: row.goal as OfficialGoal,
  goalValue: row.goal_value,
  themeId: row.theme_id,
  partnerId: row.partner_id,
  badgeId: row.badge_id,
  points: row.points,
  startsOn: row.starts_on,
  endsOn: row.ends_on,
  status: row.status as OfficialStatus,
  testersOnly: row.testers_only,
})

const toRow = (fields: OfficialFields) => ({
  title: fields.title,
  summary: fields.summary,
  goal: fields.goal,
  goal_value: fields.goalValue,
  theme_id: fields.goal === 'quests_in_theme' ? fields.themeId : null,
  partner_id: fields.partnerId,
  badge_id: fields.badgeId,
  points: fields.points,
  starts_on: fields.startsOn,
  ends_on: fields.endsOn,
  status: fields.status,
  testers_only: fields.testersOnly,
})

/** Every official challenge, for Admin › Challenges: the latest days first. */
export async function adminOfficialChallenges(): Promise<KinApiResult<OfficialChallenge[]>> {
  const result = await call(() =>
    supabase().from('official_challenges').select(COLUMNS).order('starts_on', { ascending: false }),
  )
  if (!result.ok) return result
  return { ok: true, value: ((result.value ?? []) as Row[]).map(fromRow) }
}

export async function adminOfficialChallenge(
  id: string,
): Promise<KinApiResult<OfficialChallenge | null>> {
  const result = await call(() =>
    supabase().from('official_challenges').select(COLUMNS).eq('id', id).maybeSingle(),
  )
  if (!result.ok) return result
  return { ok: true, value: result.value ? fromRow(result.value as Row) : null }
}

/**
 * Adds one (id null), its short name made from its English title, or saves it: 'locked' for a
 * change the database keeps.
 */
export async function saveOfficialChallenge(
  id: string | null,
  fields: OfficialFields,
): Promise<KinApiResult<'saved' | 'locked'>> {
  const row = toRow(fields)
  const table = () => supabase().from('official_challenges')
  try {
    const { error } = id
      ? await table().update(row).eq('id', id)
      : await insertWithSlug(
          fields.title.en ?? '',
          'challenge',
          () => table().select('slug'),
          (slug) => table().insert({ slug, ...row }),
        )
    if (!error) return { ok: true, value: 'saved' }
    if ((error as { message?: string }).message === 'challenge.locked')
      return { ok: true, value: 'locked' }
    return failure(error)
  } catch (error) {
    return failure(error)
  }
}

export async function deleteOfficialChallenge(
  id: string,
): Promise<KinApiResult<'deleted' | 'locked'>> {
  try {
    const { error } = await supabase().from('official_challenges').delete().eq('id', id)
    if (!error) return { ok: true, value: 'deleted' }
    if ((error as { message?: string }).message === 'challenge.locked') {
      return { ok: true, value: 'locked' }
    }
    return failure(error)
  } catch (error) {
    return failure(error)
  }
}

// ---------- the rider's own ----------
export interface MyOfficialChallenge {
  id: string
  title: Texts
  summary: Texts
  goal: OfficialGoal
  goalValue: number
  themeName: Texts | null
  hostName: string | null
  badge: { name: Texts; icon: string; tone: BadgeTone } | null
  points: number
  startsOn: string
  endsOn: string
  joined: boolean
  /** How far, at most the goal; counts what was done between the days, also before joining. */
  progress: number
  completedAt: string | null
}

export async function myOfficialChallenges(): Promise<KinApiResult<MyOfficialChallenge[]>> {
  const result = await call(() => supabase().rpc('my_official_challenges'))
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      id: row.id,
      title: texts(row.title),
      summary: texts(row.summary),
      goal: row.goal as OfficialGoal,
      goalValue: row.goal_value,
      themeName: row.theme_name ? texts(row.theme_name) : null,
      hostName: row.host_name,
      badge:
        row.badge_name && row.badge_icon
          ? {
              name: texts(row.badge_name),
              icon: row.badge_icon,
              tone: (row.badge_tone ?? 'sun') as BadgeTone,
            }
          : null,
      points: row.points,
      startsOn: row.starts_on,
      endsOn: row.ends_on,
      joined: row.joined,
      progress: row.progress,
      completedAt: row.completed_at,
    })),
  }
}

/** 'joined', 'already', or 'none' (not on its days, or gone). */
export async function joinOfficialChallenge(
  id: string,
): Promise<KinApiResult<'joined' | 'already' | 'none'>> {
  const result = await call(() => supabase().rpc('join_official_challenge', { challenge: id }))
  if (!result.ok) return result
  const value = result.value
  return { ok: true, value: value === 'joined' || value === 'already' ? value : 'none' }
}
