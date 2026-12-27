import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'
import { TEXT_LANGUAGES, type PartnerTexts } from './partners'

/**
 * Pitstop's Top lists (M12 task 2, part 2; RK-194, D61; supabase/migrations/*_pitstop_top.sql):
 * Quests by completions in 30 days, for everyone; Bikers among the rider's friends by quests
 * completed this month, signed in only; Routes by saves in 30 days, for everyone (M12 task 4,
 * *_route_library_app.sql). A place, a name and a count: never km or time (RK-150), never who saved.
 */
export interface TopQuest {
  place: number
  questId: string
  title: PartnerTexts
  completions: number
}

export interface TopRoute {
  place: number
  routeId: string
  title: PartnerTexts
  saves: number
}

export interface TopBiker {
  place: number
  riderId: string
  displayName: string | null
  avatarPath: string | null
  quests: number
  me: boolean
}

const texts = (value: unknown): PartnerTexts => {
  const record = (value ?? {}) as Record<string, unknown>
  return Object.fromEntries(
    TEXT_LANGUAGES.filter((lang) => typeof record[lang] === 'string').map((lang) => [
      lang,
      record[lang] as string,
    ]),
  )
}

interface QuestRow {
  place: number
  quest_id: string
  title: unknown
  completions: number
}

interface BikerRow {
  place: number
  rider_id: string
  display_name: string | null
  avatar_path: string | null
  quests: number
  me: boolean
}

export async function topQuests(): Promise<KinApiResult<TopQuest[]>> {
  const result = await call(() => supabase().rpc('top_quests'))
  if (!result.ok) return result
  return {
    ok: true,
    value: ((result.value ?? []) as unknown as QuestRow[]).map((row) => ({
      place: row.place,
      questId: row.quest_id,
      title: texts(row.title),
      completions: row.completions,
    })),
  }
}

export async function topBikers(): Promise<KinApiResult<TopBiker[]>> {
  const result = await call(() => supabase().rpc('top_bikers'))
  if (!result.ok) return result
  return {
    ok: true,
    value: ((result.value ?? []) as unknown as BikerRow[]).map((row) => ({
      place: row.place,
      riderId: row.rider_id,
      displayName: row.display_name,
      avatarPath: row.avatar_path,
      quests: row.quests,
      me: row.me,
    })),
  }
}

export async function topRoutes(): Promise<KinApiResult<TopRoute[]>> {
  const result = await call(() => supabase().rpc('top_routes'))
  if (!result.ok) return result
  return {
    ok: true,
    value: (
      (result.value ?? []) as unknown as {
        place: number
        route_id: string
        title: unknown
        saves: number
      }[]
    ).map((row) => ({
      place: row.place,
      routeId: row.route_id,
      title: texts(row.title),
      saves: row.saves,
    })),
  }
}
