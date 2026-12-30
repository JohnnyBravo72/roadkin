import { supabase } from '../supabase'
import { call, failure, type KinApiResult } from './kin'
import { removePictures, uploadPicture, type NewPicture } from './pictures'
import { TEXT_LANGUAGES, type PartnerTexts } from './partners'
import { insertWithSlug } from './slug'

/**
 * Quests in the database (M9 task 2; supabase/migrations/*_quests.sql), for the admin editor
 * (M9 task 3). Admins with the code read and write all; the database checks everything again and
 * keeps a published quest's route, points and checkpoints.
 */
export type Texts = PartnerTexts

export const THEME_ICONS = [
  'wave',
  'view',
  'sunset',
  'route',
  'compass',
  'flag',
  'cup',
  'fuel',
  'trophy',
  'flame',
  'globe',
  'moto',
] as const
export type ThemeIcon = (typeof THEME_ICONS)[number]

export const THEME_STATUSES = ['draft', 'published', 'hidden'] as const
export type ThemeStatus = (typeof THEME_STATUSES)[number]

export interface QuestThemeFields {
  name: Texts
  icon: string
  position: number
  status: ThemeStatus
  /** Published, but only the tester list and admins see it; its quests stay as they are. */
  testersOnly: boolean
}

export interface QuestTheme extends QuestThemeFields {
  id: string
  /** Its short address name (slug.ts); never shown. */
  slug: string
}

export const QUEST_KINDS = ['thematic', 'partner'] as const
export type QuestKind = (typeof QUEST_KINDS)[number]
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]
export type QuestStatus = 'draft' | 'published' | 'archived'

export interface QuestFields {
  kind: QuestKind
  themeId: string | null
  partnerId: string | null
  title: Texts
  summary: Texts
  difficulty: Difficulty
  beginnerFriendly: boolean
  inOrder: boolean
  points: number
  availableFrom: string | null
  availableUntil: string | null
  /** Published, but only the tester list and admins see it. */
  testersOnly: boolean
}

export interface Quest extends QuestFields {
  id: string
  status: QuestStatus
  routeKm: number | null
  /** The route's points, longitude first; null without one. */
  routeLine: [number, number][] | null
  /** In the public bucket partner-media; null without a cover. */
  coverPath: string | null
  /** The published quest this draft is a new version of (archived when this one is published). */
  replaces: string | null
  updatedAt: string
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

// ---------- themes ----------
const THEME_COLUMNS = 'id, slug, name, icon, position, status, testers_only'

interface ThemeRow {
  id: string
  slug: string
  name: unknown
  icon: string
  position: number
  status: string
  testers_only: boolean
}

const toTheme = (row: ThemeRow): QuestTheme => ({
  id: row.id,
  slug: row.slug,
  name: texts(row.name),
  icon: row.icon,
  position: row.position,
  status: row.status as ThemeStatus,
  testersOnly: row.testers_only,
})

export async function adminQuestThemes(): Promise<KinApiResult<QuestTheme[]>> {
  const result = await call(() =>
    supabase().from('quest_themes').select(THEME_COLUMNS).order('position').order('slug'),
  )
  if (!result.ok) return result
  return { ok: true, value: ((result.value ?? []) as ThemeRow[]).map(toTheme) }
}

export async function adminQuestTheme(id: string): Promise<KinApiResult<QuestTheme | null>> {
  const result = await call(() =>
    supabase().from('quest_themes').select(THEME_COLUMNS).eq('id', id).maybeSingle(),
  )
  if (!result.ok) return result
  return { ok: true, value: result.value ? toTheme(result.value as ThemeRow) : null }
}

/** Adds a theme (id null), its short name made from its English name, or saves one. */
export async function saveQuestTheme(
  id: string | null,
  fields: QuestThemeFields,
): Promise<KinApiResult<null>> {
  const row = {
    name: fields.name,
    icon: fields.icon,
    position: fields.position,
    status: fields.status,
    testers_only: fields.testersOnly,
  }
  const table = () => supabase().from('quest_themes')
  try {
    const { error } = id
      ? await table().update(row).eq('id', id)
      : await insertWithSlug(
          fields.name.en ?? '',
          'theme',
          () => table().select('slug'),
          (slug) => table().insert({ slug, ...row }),
        )
    return error ? failure(error) : { ok: true, value: null }
  } catch (error) {
    return failure(error)
  }
}

// ---------- quests ----------
// route_line is a computed column (supabase/migrations/*_quest_route_points.sql).
const QUEST_COLUMNS: string =
  'id, kind, theme_id, partner_id, title, summary, difficulty, beginner_friendly, in_order, points, available_from, available_until, status, route_km, route_line, cover_path, replaces, updated_at, testers_only'

interface QuestRow {
  id: string
  kind: string
  theme_id: string | null
  partner_id: string | null
  title: unknown
  summary: unknown
  difficulty: string
  beginner_friendly: boolean
  in_order: boolean
  points: number
  available_from: string | null
  available_until: string | null
  status: string
  route_km: number | null
  route_line: [number, number][] | null
  cover_path: string | null
  replaces: string | null
  updated_at: string
  testers_only: boolean
}

const toQuest = (row: QuestRow): Quest => ({
  id: row.id,
  kind: row.kind as QuestKind,
  themeId: row.theme_id,
  partnerId: row.partner_id,
  title: texts(row.title),
  summary: texts(row.summary),
  difficulty: row.difficulty as Difficulty,
  beginnerFriendly: row.beginner_friendly,
  inOrder: row.in_order,
  points: row.points,
  availableFrom: row.available_from,
  availableUntil: row.available_until,
  testersOnly: row.testers_only === true,
  status: row.status as QuestStatus,
  routeKm: row.route_km === null ? null : Number(row.route_km),
  routeLine: row.route_line ?? null,
  coverPath: row.cover_path ?? null,
  replaces: row.replaces ?? null,
  updatedAt: row.updated_at,
})

export async function adminQuests(): Promise<KinApiResult<Quest[]>> {
  const result = await call(() =>
    supabase().from('quests').select(QUEST_COLUMNS).order('updated_at', { ascending: false }),
  )
  if (!result.ok) return result
  return { ok: true, value: ((result.value ?? []) as unknown as QuestRow[]).map(toQuest) }
}

export async function adminQuest(id: string): Promise<KinApiResult<Quest | null>> {
  const result = await call(() =>
    supabase().from('quests').select(QUEST_COLUMNS).eq('id', id).maybeSingle(),
  )
  if (!result.ok) return result
  return { ok: true, value: result.value ? toQuest(result.value as unknown as QuestRow) : null }
}

function questRow(fields: QuestFields) {
  return {
    kind: fields.kind,
    theme_id: fields.kind === 'thematic' ? fields.themeId : null,
    partner_id: fields.kind === 'partner' ? fields.partnerId : null,
    title: fields.title,
    summary: fields.summary,
    difficulty: fields.difficulty,
    beginner_friendly: fields.beginnerFriendly,
    in_order: fields.inOrder,
    points: fields.points,
    available_from: fields.availableFrom,
    available_until: fields.availableUntil,
    testers_only: fields.testersOnly,
  }
}

/** Adds a draft (id null) or saves a quest's details; answers its id. */
export async function saveQuest(
  id: string | null,
  fields: QuestFields,
): Promise<KinApiResult<string>> {
  const row = questRow(fields)
  const result = id
    ? await call(() => supabase().from('quests').update(row).eq('id', id).select('id').single())
    : await call(() => supabase().from('quests').insert(row).select('id').single())
  if (!result.ok) return result
  const saved = result.value as { id: string } | null
  return saved ? { ok: true, value: saved.id } : { ok: false, error: 'unknown' }
}

/** Only a draft is deleted; a published quest is archived (the database says so too). */
export async function deleteQuest(id: string): Promise<KinApiResult<null>> {
  const result = await call(() => supabase().from('quests').delete().eq('id', id))
  return result.ok ? { ok: true, value: null } : result
}

/** A draft's route, longitude first (M9 task 3, part 3b); the database works out its length. */
export async function saveQuestRoute(
  id: string,
  points: [number, number][],
): Promise<KinApiResult<null>> {
  const line = `SRID=4326;LINESTRING(${points.map(([lng, lat]) => `${lng} ${lat}`).join(', ')})`
  const result = await call(() => supabase().from('quests').update({ route: line }).eq('id', id))
  return result.ok ? { ok: true, value: null } : result
}

// ---------- checkpoints (M9 task 3, part 3c) ----------
export const RADII = [50, 100, 150, 200] as const
/** A quest's checkpoints, at most (quest_checkpoints.position). */
export const MAX_SPOTS = 30

/**
 * Saves all of a draft's marks at once, in this order: one with an id moves and keeps its texts,
 * one without is new, and a checkpoint left out goes (save_quest_spots, *_quest_spots.sql).
 */
export async function saveQuestSpots(
  questId: string,
  spots: { id?: string; at: [number, number] }[],
): Promise<KinApiResult<null>> {
  const result = await call(() =>
    supabase().rpc('save_quest_spots', {
      quest: questId,
      spots: spots.map(({ id, at: [lng, lat] }) => ({ ...(id ? { id } : {}), lat, lng })),
    }),
  )
  return result.ok ? { ok: true, value: null } : result
}

export interface CheckpointFields {
  name: Texts
  hint: Texts
  photoRule: Texts
  lat: number
  lng: number
  radiusM: number
}

export interface Checkpoint extends CheckpointFields {
  id: string
  questId: string
  position: number
}

// lat and lng are computed columns (supabase/migrations/*_quest_route_points.sql).
const CHECKPOINT_COLUMNS: string =
  'id, quest_id, position, name, hint, photo_rule, lat, lng, radius_m'

interface CheckpointRow {
  id: string
  quest_id: string
  position: number
  name: unknown
  hint: unknown
  photo_rule: unknown
  lat: number
  lng: number
  radius_m: number
}

const toCheckpoint = (row: CheckpointRow): Checkpoint => ({
  id: row.id,
  questId: row.quest_id,
  position: row.position,
  name: texts(row.name),
  hint: texts(row.hint),
  photoRule: texts(row.photo_rule),
  lat: row.lat,
  lng: row.lng,
  radiusM: row.radius_m,
})

/** A quest's checkpoints in their order. */
export async function adminCheckpoints(questId: string): Promise<KinApiResult<Checkpoint[]>> {
  const result = await call(() =>
    supabase()
      .from('quest_checkpoints')
      .select(CHECKPOINT_COLUMNS)
      .eq('quest_id', questId)
      .order('position'),
  )
  if (!result.ok) return result
  return { ok: true, value: ((result.value ?? []) as unknown as CheckpointRow[]).map(toCheckpoint) }
}

export async function adminCheckpoint(id: string): Promise<KinApiResult<Checkpoint | null>> {
  const result = await call(() =>
    supabase().from('quest_checkpoints').select(CHECKPOINT_COLUMNS).eq('id', id).maybeSingle(),
  )
  if (!result.ok) return result
  return {
    ok: true,
    value: result.value ? toCheckpoint(result.value as unknown as CheckpointRow) : null,
  }
}

/**
 * Adds a checkpoint after the others (id null) or saves one. On a published quest only its texts
 * change: the database keeps the place, radius and order.
 */
export async function saveCheckpoint(
  id: string | null,
  questId: string,
  position: number,
  fields: CheckpointFields,
): Promise<KinApiResult<null>> {
  const row = {
    quest_id: questId,
    position,
    name: fields.name,
    hint: Object.keys(fields.hint).length ? fields.hint : null,
    photo_rule: fields.photoRule,
    location: `SRID=4326;POINT(${fields.lng} ${fields.lat})`,
    radius_m: fields.radiusM,
  }
  const result = id
    ? await call(() => supabase().from('quest_checkpoints').update(row).eq('id', id))
    : await call(() => supabase().from('quest_checkpoints').insert(row))
  return result.ok ? { ok: true, value: null } : result
}

export async function deleteCheckpoint(id: string): Promise<KinApiResult<null>> {
  const result = await call(() => supabase().from('quest_checkpoints').delete().eq('id', id))
  return result.ok ? { ok: true, value: null } : result
}

/** Why a quest can't be published yet, as the database says it (quests_guard and the checks). */
export type PublishAnswer = 'published' | 'noCheckpoints' | 'checkpointTexts' | 'needs'

/** Draft → published; the database checks everything a published quest needs. */
export async function publishQuest(id: string): Promise<KinApiResult<PublishAnswer>> {
  try {
    const { error } = await supabase().from('quests').update({ status: 'published' }).eq('id', id)
    if (!error) return { ok: true, value: 'published' }
    const message = (error as { message?: string }).message ?? ''
    if (message.includes('quest.no_checkpoints')) return { ok: true, value: 'noCheckpoints' }
    if (message.includes('quest.checkpoint_texts')) return { ok: true, value: 'checkpointTexts' }
    if ((error as { code?: string }).code === '23514') return { ok: true, value: 'needs' }
    return failure(error)
  } catch (error) {
    return failure(error)
  }
}

/** Published → archived: riders no longer see it; running quests finish on it (M10). */
export async function archiveQuest(id: string): Promise<KinApiResult<null>> {
  const result = await call(() =>
    supabase().from('quests').update({ status: 'archived' }).eq('id', id),
  )
  return result.ok ? { ok: true, value: null } : result
}

// ---------- part 3d ----------
/** A new draft with the same details, route and checkpoints (no cover); answers its id. */
export async function copyQuest(id: string): Promise<KinApiResult<string>> {
  const result = await call(() => supabase().rpc('copy_quest', { quest: id }))
  return result.ok ? { ok: true, value: String(result.value) } : result
}

/** Swaps a draft's checkpoint with the one before (up) or after. */
export async function moveCheckpoint(id: string, up: boolean): Promise<KinApiResult<boolean>> {
  const result = await call(() => supabase().rpc('move_quest_checkpoint', { checkpoint: id, up }))
  return result.ok ? { ok: true, value: result.value === true } : result
}

/**
 * Puts up a quest's cover (re-encoded on the phone: no metadata), or with null takes it away; the
 * old file goes once the quest points elsewhere. Answers the new path. Texts and the cover may
 * still change once a quest is published.
 */
export async function setQuestCover(
  questId: string,
  image: NewPicture | null,
  oldPath: string | null,
): Promise<KinApiResult<string | null>> {
  const uploaded = image ? await uploadPicture(`quests/${questId}`, image) : null
  if (uploaded && !uploaded.ok) return uploaded
  const path = uploaded?.value ?? null
  const saved = await call(() =>
    supabase().from('quests').update({ cover_path: path }).eq('id', questId),
  )
  if (!saved.ok) {
    await removePictures(path)
    return saved
  }
  await removePictures(oldPath)
  return { ok: true, value: path }
}

// ---------- the Quest tab (M9 task 4): what riders read ----------
export interface QuestCard {
  id: string
  kind: QuestKind
  title: Texts
  summary: Texts
  difficulty: Difficulty
  beginnerFriendly: boolean
  points: number
  routeKm: number | null
  coverPath: string | null
  themeName: Texts | null
  themeIcon: string | null
  partnerName: string | null
  checkpointCount: number
  /** The first checkpoint's place, longitude first, for the distance from the rider. */
  start: [number, number] | null
  /** When it was first published; empty for a draft. */
  publishedAt: string
  availableFrom: string | null
  availableUntil: string | null
}

export interface QuestDetail extends QuestCard {
  status: QuestStatus
  inOrder: boolean
  routeLine: [number, number][] | null
  checkpoints: Checkpoint[]
}

const CARD_COLUMNS =
  'id, kind, title, summary, difficulty, beginner_friendly, points, route_km, cover_path, published_at, available_from, available_until, quest_themes(name, icon), partners(name)'

interface CardRow {
  id: string
  kind: string
  title: unknown
  summary: unknown
  difficulty: string
  beginner_friendly: boolean
  points: number
  route_km: number | null
  cover_path: string | null
  published_at?: string | null
  available_from: string | null
  available_until: string | null
  quest_themes: { name: unknown; icon: string } | null
  partners: { name: string } | null
  quest_checkpoints?: { position?: number; lat?: number; lng?: number }[]
}

function firstPlace(
  checkpoints: { position?: number; lat?: number; lng?: number }[],
): [number, number] | null {
  const first = [...checkpoints].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0]
  return first && typeof first.lng === 'number' && typeof first.lat === 'number'
    ? [first.lng, first.lat]
    : null
}

const toCard = (row: CardRow): QuestCard => ({
  id: row.id,
  kind: row.kind as QuestKind,
  title: texts(row.title),
  summary: texts(row.summary),
  difficulty: row.difficulty as Difficulty,
  beginnerFriendly: row.beginner_friendly,
  points: row.points,
  routeKm: row.route_km === null ? null : Number(row.route_km),
  coverPath: row.cover_path,
  themeName: row.quest_themes ? texts(row.quest_themes.name) : null,
  themeIcon: row.quest_themes?.icon ?? null,
  partnerName: row.partners?.name ?? null,
  checkpointCount: row.quest_checkpoints?.length ?? 0,
  start: firstPlace(row.quest_checkpoints ?? []),
  publishedAt: row.published_at ?? '',
  availableFrom: row.available_from,
  availableUntil: row.available_until,
})

/** Whether a quest can be taken today (no dates: always). Dates are the rider's own day. */
export function availableToday(
  quest: Pick<QuestCard, 'availableFrom' | 'availableUntil'>,
  today: string,
): boolean {
  return (
    (!quest.availableFrom || quest.availableFrom <= today) &&
    (!quest.availableUntil || quest.availableUntil >= today)
  )
}

/** Published quests of one kind, newest first. Staff see the same as riders here. */
export async function publishedQuests(kind: QuestKind): Promise<KinApiResult<QuestCard[]>> {
  const columns: string = `${CARD_COLUMNS}, quest_checkpoints(id, position, lat, lng)`
  const result = await call(() =>
    supabase()
      .from('quests')
      .select(columns)
      .eq('status', 'published')
      .eq('kind', kind)
      .order('published_at', { ascending: false }),
  )
  if (!result.ok) return result
  return { ok: true, value: ((result.value ?? []) as unknown as CardRow[]).map(toCard) }
}

/** A partner's published quests, newest first, for its page in Pitstop (M12 task 2). */
export async function partnerQuests(partnerId: string): Promise<KinApiResult<QuestCard[]>> {
  const columns: string = `${CARD_COLUMNS}, quest_checkpoints(id, position, lat, lng)`
  const result = await call(() =>
    supabase()
      .from('quests')
      .select(columns)
      .eq('status', 'published')
      .eq('partner_id', partnerId)
      .order('published_at', { ascending: false }),
  )
  if (!result.ok) return result
  return { ok: true, value: ((result.value ?? []) as unknown as CardRow[]).map(toCard) }
}

/**
 * One quest with its route and checkpoints. Riders read only a published one; an admin may open a
 * draft too, as its preview (M9 task 3).
 */
export async function questDetail(id: string): Promise<KinApiResult<QuestDetail | null>> {
  const columns: string = `${CARD_COLUMNS}, status, in_order, route_line, quest_checkpoints(${CHECKPOINT_COLUMNS})`
  const result = await call(() =>
    supabase()
      .from('quests')
      .select(columns)
      .eq('id', id)
      .order('position', { referencedTable: 'quest_checkpoints' })
      .maybeSingle(),
  )
  if (!result.ok) return result
  if (!result.value) return { ok: true, value: null }
  const row = result.value as unknown as CardRow & {
    status: string
    in_order: boolean
    route_line: [number, number][] | null
    quest_checkpoints: CheckpointRow[]
  }
  return {
    ok: true,
    value: {
      ...toCard({
        ...row,
        quest_checkpoints: row.quest_checkpoints as unknown as CardRow['quest_checkpoints'],
      }),
      status: row.status as QuestStatus,
      inOrder: row.in_order,
      routeLine: row.route_line,
      checkpoints: (row.quest_checkpoints ?? []).map(toCheckpoint),
    },
  }
}

// ---------- the Map tab (M12 task 5) ----------
export interface CheckpointPlace {
  id: string
  name: Texts
  questId: string
  questTitle: Texts
  point: [number, number]
}

/** The checkpoints of published quests that can be ridden today, for the map's layer. */
export async function questCheckpointPlaces(): Promise<KinApiResult<CheckpointPlace[]>> {
  const columns: string =
    'id, title, available_from, available_until, quest_checkpoints(id, name, lat, lng)'
  const result = await call(() =>
    supabase().from('quests').select(columns).eq('status', 'published'),
  )
  if (!result.ok) return result
  const rows = (result.value ?? []) as unknown as {
    id: string
    title: unknown
    available_from: string | null
    available_until: string | null
    quest_checkpoints: { id: string; name: unknown; lat: number; lng: number }[] | null
  }[]
  const now = new Date()
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-')
  return {
    ok: true,
    value: rows
      .filter((row) =>
        availableToday(
          { availableFrom: row.available_from, availableUntil: row.available_until },
          today,
        ),
      )
      .flatMap((row) =>
        (row.quest_checkpoints ?? []).map((checkpoint) => ({
          id: checkpoint.id,
          name: texts(checkpoint.name),
          questId: row.id,
          questTitle: texts(row.title),
          point: [checkpoint.lng, checkpoint.lat] as [number, number],
        })),
      ),
  }
}
