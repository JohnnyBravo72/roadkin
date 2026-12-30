import { supabase } from '../supabase'
import { call, failure, type KinApiResult } from './kin'
import { removePictures, uploadPicture, type NewPicture } from './pictures'
import { TEXT_LANGUAGES } from './partners'
import type { Texts } from './quests'

/**
 * The route library in the database (M12 task 3; supabase/migrations/*_routes.sql): the admin
 * editor, where admins with the code read and write all, and the database checks everything again
 * and works out a route's length and start town from its line; and what riders read and save
 * (M12 task 4).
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
  /** Published, but only the tester list and admins see it. */
  testersOnly: boolean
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
  'id, title, summary, kinds, surface, learner_friendly, quest_id, status, route_km, route_line, start_town, start_near, cover_path, updated_at, testers_only'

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
  testers_only: boolean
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
  testersOnly: row.testers_only === true,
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
  testers_only: fields.testersOnly,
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

// ---------- what riders read and save (M12 task 4) ----------
export interface RouteCard {
  id: string
  title: Texts
  summary: Texts
  kinds: RouteKind[]
  surface: Surface
  learnerFriendly: boolean
  routeKm: number | null
  startTown: string | null
  startNear: boolean
  coverPath: string | null
  /** The line's outline for a card, longitude first (route_sketch: a few dozen points). */
  sketch: [number, number][] | null
}

export interface RouteDetail extends RouteCard {
  status: RouteStatus
  routeLine: [number, number][] | null
  /** The quest that runs on it, only while that quest is published (its friend challenge). */
  quest: { id: string; title: Texts } | null
}

// route_sketch and route_line are computed columns (*_route_library_app.sql, *_routes.sql).
const CARD_COLUMNS =
  'id, title, summary, kinds, surface, learner_friendly, route_km, start_town, start_near, cover_path, route_sketch'

interface CardRow {
  id: string
  title: unknown
  summary: unknown
  kinds: string[] | null
  surface: string
  learner_friendly: boolean
  route_km: number | null
  start_town: string | null
  start_near: boolean | null
  cover_path: string | null
  route_sketch: [number, number][] | null
}

const toCard = (row: CardRow): RouteCard => ({
  id: row.id,
  title: texts(row.title),
  summary: texts(row.summary),
  kinds: (row.kinds ?? []).filter((kind): kind is RouteKind =>
    (ROUTE_KINDS as readonly string[]).includes(kind),
  ),
  surface: row.surface as Surface,
  learnerFriendly: row.learner_friendly,
  routeKm: row.route_km === null ? null : Number(row.route_km),
  startTown: row.start_town,
  startNear: row.start_near === true,
  coverPath: row.cover_path,
  sketch: row.route_sketch ?? null,
})

/**
 * The library: published routes, newest first, for everyone (D32). The status filter is the app's
 * own too, since the table's rules also let an admin read drafts.
 */
export async function publishedRoutes(): Promise<KinApiResult<RouteCard[]>> {
  const result = await call(() =>
    supabase()
      .from('routes')
      .select(CARD_COLUMNS)
      .eq('status', 'published')
      .order('published_at', { ascending: false }),
  )
  if (!result.ok) return result
  return { ok: true, value: ((result.value ?? []) as unknown as CardRow[]).map(toCard) }
}

/** One route with its line and quest. Riders read only a published one; an admin a draft too. */
export async function routeDetail(id: string): Promise<KinApiResult<RouteDetail | null>> {
  const columns: string = `${CARD_COLUMNS}, status, route_line, quests(id, status, title)`
  const result = await call(() =>
    supabase().from('routes').select(columns).eq('id', id).maybeSingle(),
  )
  if (!result.ok) return result
  if (!result.value) return { ok: true, value: null }
  const row = result.value as unknown as CardRow & {
    status: string
    route_line: [number, number][] | null
    quests: { id: string; status: string; title: unknown } | null
  }
  return {
    ok: true,
    value: {
      ...toCard(row),
      status: row.status as RouteStatus,
      routeLine: row.route_line ?? null,
      quest:
        row.quests && row.quests.status === 'published'
          ? { id: row.quests.id, title: texts(row.quests.title) }
          : null,
    },
  }
}

/** The rider's saved routes that are still in the library, the latest saved first (RK-045). */
export async function mySavedRoutes(): Promise<KinApiResult<RouteCard[]>> {
  const columns: string = `saved_at, routes!inner(${CARD_COLUMNS})`
  const result = await call(() =>
    supabase()
      .from('saved_routes')
      .select(columns)
      .eq('routes.status', 'published')
      .order('saved_at', { ascending: false }),
  )
  if (!result.ok) return result
  const rows = (result.value ?? []) as unknown as { routes: CardRow | null }[]
  return {
    ok: true,
    value: rows.flatMap((row) => (row.routes ? [toCard(row.routes)] : [])),
  }
}

/** How many of the rider's saved routes are still in the library, for Home's row. */
export async function mySavedRouteCount(): Promise<KinApiResult<number>> {
  try {
    const { count, error } = await supabase()
      .from('saved_routes')
      .select('route_id, routes!inner(id)', { count: 'exact', head: true })
      .eq('routes.status', 'published')
    if (error) return failure(error)
    return { ok: true, value: count ?? 0 }
  } catch (error) {
    return failure(error)
  }
}

/** Which routes the rider saved (the database shows a rider their own saves only). */
export async function mySavedRouteIds(): Promise<KinApiResult<Set<string>>> {
  const result = await call(() => supabase().from('saved_routes').select('route_id'))
  if (!result.ok) return result
  const rows = (result.value ?? []) as { route_id: string }[]
  return { ok: true, value: new Set(rows.map((row) => row.route_id)) }
}

/** Saves a route for the signed-in rider (RK-044); saving one already saved is fine. */
export async function saveRouteForMe(routeId: string): Promise<KinApiResult<null>> {
  try {
    const { error } = await supabase().from('saved_routes').insert({ route_id: routeId })
    if (!error || (error as { code?: string }).code === '23505') return { ok: true, value: null }
    return failure(error)
  } catch (error) {
    return failure(error)
  }
}

/** Takes a route off the rider's saved routes. */
export async function forgetSavedRoute(routeId: string): Promise<KinApiResult<null>> {
  const result = await call(() => supabase().from('saved_routes').delete().eq('route_id', routeId))
  return result.ok ? { ok: true, value: null } : result
}

/**
 * Puts up a route's cover (re-encoded on the phone: no metadata), or with null takes it away; the
 * old file goes once the route points elsewhere. Answers the new path.
 */
export async function setRouteCover(
  routeId: string,
  image: NewPicture | null,
  oldPath: string | null,
): Promise<KinApiResult<string | null>> {
  const uploaded = image ? await uploadPicture(`routes/${routeId}`, image) : null
  if (uploaded && !uploaded.ok) return uploaded
  const path = uploaded?.value ?? null
  const saved = await call(() =>
    supabase().from('routes').update({ cover_path: path }).eq('id', routeId),
  )
  if (!saved.ok) {
    await removePictures(path)
    return saved
  }
  await removePictures(oldPath)
  return { ok: true, value: path }
}
