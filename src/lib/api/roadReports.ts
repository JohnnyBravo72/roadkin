import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'

/**
 * Road reports (M12 task 6, RK-196, RK-197; supabase/migrations/*_road_reports.sql): an accident
 * or a hazard where a rider stood. The database never says who reported or voted. There is no
 * police, radar or speed-camera kind (D30).
 */
export const HAZARDS = [
  'gravel',
  'roadworks',
  'oil',
  'animals',
  'pothole',
  'water',
  'obstacle',
  'broken_down_vehicle',
  'poor_visibility',
] as const
export type Hazard = (typeof HAZARDS)[number]
export type RoadKind = 'accident' | Hazard

export interface RoadReport {
  id: string
  what: RoadKind
  point: [number, number]
  /** When someone last said it is there. */
  confirmedAt: string
  /** The rider's own report: their Gone ends it. */
  mine: boolean
  /** The rider's own word on it; null without one. */
  stillThere: boolean | null
}

interface Row {
  id: string
  kind: string
  subtype: string | null
  lat: number
  lng: number
  confirmed_at: string
  mine: boolean
  my_vote: boolean | null
}

/** The active reports, for a signed-in rider. */
export async function roadReports(): Promise<KinApiResult<RoadReport[]>> {
  const result = await call(() => supabase().rpc('road_reports_now'))
  if (!result.ok) return result
  return {
    ok: true,
    value: ((result.value ?? []) as unknown as Row[]).flatMap((row): RoadReport[] => {
      const what = row.kind === 'accident' ? 'accident' : (row.subtype as Hazard)
      if (what !== 'accident' && !HAZARDS.includes(what)) return []
      return [
        {
          id: row.id,
          what,
          point: [row.lng, row.lat],
          confirmedAt: row.confirmed_at,
          mine: row.mine,
          stillThere: row.my_vote,
        },
      ]
    }),
  }
}

export type ReportAnswer = 'reported' | 'confirmed' | 'poorAccuracy' | 'tooMany'
const ANSWERS: Record<string, ReportAnswer> = {
  reported: 'reported',
  confirmed: 'confirmed',
  poor_accuracy: 'poorAccuracy',
  too_many: 'tooMany',
}

/** Reports what is on the road at this one reading of the phone's position. */
export async function reportRoad(
  what: RoadKind,
  at: { lat: number; lng: number; accuracy: number },
): Promise<KinApiResult<ReportAnswer>> {
  const accident = what === 'accident'
  const result = await call(() =>
    supabase().rpc('report_road', {
      kind: accident ? 'accident' : 'observation',
      // The generated type has no null; an accident has no subtype.
      subtype: (accident ? null : what) as string,
      ...at,
    }),
  )
  if (!result.ok) return result
  const answer = ANSWERS[String(result.value)]
  return answer ? { ok: true, value: answer } : { ok: false, error: 'unknown' }
}

/** Still there (true) or Gone. */
export async function voteRoadReport(
  report: string,
  stillThere: boolean,
): Promise<KinApiResult<'voted' | 'ended' | 'tooMany'>> {
  const result = await call(() =>
    supabase().rpc('vote_road_report', { report, still_there: stillThere }),
  )
  if (!result.ok) return result
  const answer = result.value === 'too_many' ? 'tooMany' : result.value
  return answer === 'voted' || answer === 'ended' || answer === 'tooMany'
    ? { ok: true, value: answer }
    : { ok: false, error: 'unknown' }
}

/** A moderator, with the code typed, takes a false report off the map. */
export async function hideRoadReport(report: string): Promise<KinApiResult<null>> {
  const result = await call(() => supabase().rpc('hide_road_report', { report }))
  return result.ok ? { ok: true, value: null } : result
}
