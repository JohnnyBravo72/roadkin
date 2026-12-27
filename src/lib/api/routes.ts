import { supabase } from '../supabase'
import { call, failure, type KinApiResult } from './kin'
import { TEXT_LANGUAGES } from './partners'
import type { Texts } from './quests'

/**
 * The route library in the database (M12 task 3; supabase/migrations/*_routes.sql), for the admin
 * editor. Admins with the code read and write all; the database checks everything again and works
 * out a route's length and start town from its line. Riders' reads and saves come in task 4.
 */
export const ROUTE_KINDS = ['coast', 'twisties', 'forest', 'castles', 'abroad'] as const
export type RouteKind = (typeof ROUTE_KINDS)[number]
export const SURFACES = ['paved', 'some_gravel', 'gravel'] as const
export type Surface = (typeof SURFACES)[number]
export type RouteStatus = 'draft' | 'published' | 'archived'

export interface RouteFields {
  title: Texts
  summary: Texts
  kinds: RouteKind[]
  surface: Surface
  learnerFriendly: boolean
  /** The quest that runs on it, if any. */
  questId: string | null
}

export interface Route extends RouteFields {
  id: string
  status: RouteStatus
  routeKm: number | null
  /** The line's points, longitude first; null without one. */
  routeLine: [number, number][] | null
  /** The town it starts in (or near, with startNear), from the ride-outs' town list. */
  startTown: string | null
  startNear: boolean
  /** In the public bucket partner-media; null without a cover. */
  coverPath: string | null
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

// route_line is a computed column (supabase/migrations/*_routes.sql).
const ROUTE_COLUMNS: string =
  'id, title, summary, kinds, surface, learner_friendly, quest_id, status, route_km, route_line, start_town, start_near, cover_path, updated_at'

interface RouteRow {
  id: string
  title: unknown
  summary: unknown
  kinds: string[] | null
  surface: string
  learner_friendly: boolean
  quest_id: string | null
  status: string
  route_km: number | null
  route_line: [number, number][] | null
  start_town: string | null
  start_near: boolean | null
  cover_path: string | null
  updated_at: string
}

const toRoute = (row: RouteRow): Route => ({
  id: row.id,
  title: texts(row.title),
  summary: texts(row.summary),
  kinds: (row.kinds ?? []).filter((kind): kind is RouteKind =>
    (ROUTE_KINDS as readonly string[]).includes(kind),
  ),
  surface: row.surface as Surface,
  learnerFriendly: row.learner_friendly,
  questId: row.quest_id,
  status: row.status as RouteStatus,
  routeKm: row.route_km === null ? null : Number(row.route_km),
  routeLine: row.route_line ?? null,
  startTown: row.start_town,
  startNear: row.start_near === true,
  coverPath: row.cover_path ?? null,
  updatedAt: row.updated_at,
})

/** Every route, newest changed first. */
export async function adminRoutes(): Promise<KinApiResult<Route[]>> {
  const result = await call(() =>
    supabase().from('routes').select(ROUTE_COLUMNS).order('updated_at', { ascending: false }),
  )
  if (!result.ok) return result
  return { ok: true, value: ((result.value ?? []) as unknown as RouteRow[]).map(toRoute) }
}

export async function adminRoute(id: string): Promise<KinApiResult<Route | null>> {
  const result = await call(() =>
    supabase().from('routes').select(ROUTE_COLUMNS).eq('id', id).maybeSingle(),
  )
  if (!result.ok) return result
  return { ok: true, value: result.value ? toRoute(result.value as unknown as RouteRow) : null }
}

/** The route a quest runs on, for the quest editor; null without one. */
export async function routeOfQuest(
  questId: string,
): Promise<KinApiResult<Pick<Route, 'id' | 'title' | 'status'> | null>> {
  const result = await call(() =>
    supabase().from('routes').select('id, title, status').eq('quest_id', questId).maybeSingle(),
  )
  if (!result.ok) return result
  const row = result.value as { id: string; title: unknown; status: string } | null
  return {
    ok: true,
    value: row ? { id: row.id, title: texts(row.title), status: row.status as RouteStatus } : null,
  }
}

const routeRow = (fields: RouteFields) => ({
  title: fields.title,
  summary: fields.summary,
  kinds: fields.kinds,
  surface: fields.surface,
  learner_friendly: fields.learnerFriendly,
  quest_id: fields.questId,
})

/**
 * Adds a draft (id null) or saves a route's details; answers its id, or 'questTaken' when the
 * quest picked runs on another route already (one route a quest).
 */
export async function saveRoute(
  id: string | null,
  fields: RouteFields,
): Promise<KinApiResult<string>> {
  const row = routeRow(fields)
  try {
    const { data, error } = id
      ? await supabase().from('routes').update(row).eq('id', id).select('id').single()
      : await supabase().from('routes').insert(row).select('id').single()
    if (error) {
      return (error as { code?: string }).code === '23505'
        ? { ok: true, value: 'questTaken' }
        : failure(error)
    }
    return data ? { ok: true, value: data.id } : { ok: false, error: 'unknown' }
  } catch (error) {
    return failure(error)
  }
}

/** Only a draft is deleted; riders may have saved the others (the database says so too). */
export async function deleteRoute(id: string): Promise<KinApiResult<null>> {
  const result = await call(() => supabase().from('routes').delete().eq('id', id))
  return result.ok ? { ok: true, value: null } : result
}

/** A route's line, longitude first; the database works out its length and start town. */
export async function saveRouteLine(
  id: string,
  points: [number, number][],
): Promise<KinApiResult<null>> {
  const line = `SRID=4326;LINESTRING(${points.map(([lng, lat]) => `${lng} ${lat}`).join(', ')})`
  const result = await call(() => supabase().from('routes').update({ line }).eq('id', id))
  return result.ok ? { ok: true, value: null } : result
}

/**
 * Draft or archived → published, or published → archived. Publishing answers 'needs' when the
 * route lacks its English or Latvian title or its line.
 */
export async function setRouteStatus(
  id: string,
  status: 'published' | 'archived',
): Promise<KinApiResult<'done' | 'needs'>> {
  try {
    const { error } = await supabase().from('routes').update({ status }).eq('id', id)
    if (!error) return { ok: true, value: 'done' }
    if ((error as { code?: string }).code === '23514') return { ok: true, value: 'needs' }
    return failure(error)
  } catch (error) {
    return failure(error)
  }
}

/** A draft route from a quest (or the quest's route, when it has one); answers its id. */
export async function routeFromQuest(questId: string): Promise<KinApiResult<string>> {
  const result = await call(() => supabase().rpc('route_from_quest', { quest: questId }))
  return result.ok ? { ok: true, value: String(result.value) } : result
}

/**
 * Puts up a route's cover (re-encoded on the phone: no metadata), or with null takes it away; the
 * old file goes once the route points elsewhere. Answers the new path.
 */
export async function setRouteCover(
  routeId: string,
  image: { blob: Blob; extension: string } | null,
  oldPath: string | null,
): Promise<KinApiResult<string | null>> {
  const storage = () => supabase().storage.from('partner-media')
  const path = image ? `routes/${routeId}/${Date.now()}.${image.extension}` : null
  if (image && path) {
    const uploaded = await call(() =>
      storage().upload(path, image.blob, { contentType: image.blob.type, upsert: false }),
    )
    if (!uploaded.ok) return uploaded
  }
  const saved = await call(() =>
    supabase().from('routes').update({ cover_path: path }).eq('id', routeId),
  )
  if (!saved.ok) {
    if (path) await call(() => storage().remove([path]))
    return saved
  }
  if (oldPath) await call(() => storage().remove([oldPath]))
  return { ok: true, value: path }
}
