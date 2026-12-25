import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'

/**
 * Points (M10 task 3, RK-180, RK-181; supabase/migrations/*_points.sql, PROJECT_PLAN.md §6). The
 * database writes them, once per quest and at most 1 000 a day; the rider only reads them.
 */

export interface MyPoints {
  balance: number
  /** Earned since joining, for the level (D29): spending and expiry don't lower it. */
  earned: number
  /** Earned this calendar year. */
  season: number
}

export type PointsKind =
  | 'quest'
  | 'challenge'
  | 'official_challenge'
  | 'badge'
  | 'adjustment'
  | 'reversal'
  | 'expiry'
  | 'spend'

const KINDS: readonly PointsKind[] = [
  'quest',
  'challenge',
  'official_challenge',
  'badge',
  'adjustment',
  'reversal',
  'expiry',
  'spend',
]

export interface PointsEntry {
  id: number
  amount: number
  kind: PointsKind
  /** Shown with a correction or points taken back. */
  note: string | null
  at: string
  /** A quest's title, in every language it has. */
  questTitle: Record<string, string> | null
  /** A badge's name, in every language it has (M11 task 1). */
  badgeName: Record<string, string> | null
}

/** The page of history read at a time. */
export const HISTORY_PAGE = 30

export async function myPoints(): Promise<KinApiResult<MyPoints>> {
  const result = await call(() => supabase().rpc('my_points'))
  if (!result.ok) return result
  const row = result.value?.[0]
  return {
    ok: true,
    value: { balance: row?.balance ?? 0, earned: row?.earned ?? 0, season: row?.season ?? 0 },
  }
}

/** The rider's points, newest first; `before` reads the page before that row. */
export async function pointsHistory(before?: number): Promise<KinApiResult<PointsEntry[]>> {
  const result = await call(() =>
    supabase().rpc('my_points_history', { before, page: HISTORY_PAGE }),
  )
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).flatMap((row) => {
      const kind = KINDS.find((k) => k === row.kind)
      if (!kind) return []
      return [
        {
          id: row.id,
          amount: row.amount,
          kind,
          note: row.note,
          at: row.created_at,
          questTitle:
            row.quest_title && typeof row.quest_title === 'object'
              ? (row.quest_title as Record<string, string>)
              : null,
          badgeName:
            row.badge_name && typeof row.badge_name === 'object'
              ? (row.badge_name as Record<string, string>)
              : null,
        },
      ]
    }),
  }
}

/** What a completed quest paid: its points, fewer when the day's 1 000 was full, or none. */
export async function questPoints(runId: string): Promise<KinApiResult<number>> {
  const result = await call<{ amount: number }>(() =>
    supabase()
      .from('points_ledger')
      .select('amount')
      .eq('kind', 'quest')
      .eq('source_id', runId)
      .maybeSingle(),
  )
  if (!result.ok) return result
  return { ok: true, value: result.value?.amount ?? 0 }
}
