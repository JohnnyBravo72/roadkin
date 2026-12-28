import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'

/**
 * Reviewing flagged check-ins (M10 task 5, RK-191; supabase/migrations/*_checkin_review.sql). The
 * database shows a moderator with the second factor only the quests waiting for review, never
 * their own; their photos open through openCheckinPhoto (moderation.ts), audited, 60 seconds.
 */

export type CheckinFlag = 'travel'

export interface ReviewCheckin {
  id: string
  position: number
  name: Record<string, string>
  at: string
  distance: number
  accuracy: number
  flags: CheckinFlag[]
  hasPhoto: boolean
  /** For `travel`: how far and how many minutes from the rider's previous check-in. */
  previousKm: number | null
  previousMinutes: number | null
}

export interface QuestReview {
  runId: string
  questTitle: Record<string, string>
  questPoints: number
  riderId: string
  riderName: string | null
  riderHandle: string | null
  startedAt: string
  checkins: ReviewCheckin[]
}

const FLAGS: readonly CheckinFlag[] = ['travel']

function texts(value: unknown): Record<string, string> {
  return value && typeof value === 'object' ? (value as Record<string, string>) : {}
}

function checkinOf(raw: unknown): ReviewCheckin[] {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (typeof value.id !== 'string' || typeof value.at !== 'string') return []
  const number = (key: string) => (typeof value[key] === 'number' ? (value[key] as number) : null)
  const flags = Array.isArray(value.flags)
    ? value.flags.flatMap((flag) => FLAGS.filter((f) => f === flag))
    : []
  return [
    {
      id: value.id,
      position: number('position') ?? 0,
      name: texts(value.name),
      at: value.at,
      distance: number('distance_m') ?? 0,
      accuracy: number('accuracy_m') ?? 0,
      flags,
      hasPhoto: value.has_photo === true,
      previousKm: number('previous_km'),
      previousMinutes: number('previous_minutes'),
    },
  ]
}

/** The quests waiting for review, the oldest first. */
export async function checkinReviewQueue(): Promise<KinApiResult<QuestReview[]>> {
  const result = await call(() => supabase().rpc('checkin_review_queue'))
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      runId: row.run_id,
      questTitle: texts(row.quest_title),
      questPoints: row.quest_points,
      riderId: row.rider_id,
      riderName: row.display_name,
      riderHandle: row.handle,
      startedAt: row.started_at,
      checkins: Array.isArray(row.checkins) ? row.checkins.flatMap(checkinOf) : [],
    })),
  }
}

/**
 * The staff member's own quests that wait while no other staff member can review them (D92): one
 * who isn't suspended and has an authenticator app set up.
 */
export async function stuckReviews(): Promise<
  KinApiResult<{ runId: string; questTitle: Record<string, string> }[]>
> {
  const result = await call(() => supabase().rpc('checkin_reviews_stuck'))
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      runId: row.run_id,
      questTitle: texts(row.quest_title),
    })),
  }
}

export type ReviewAnswer = 'approved' | 'rejected' | 'notPending'

/** Approve (the quest completes and pays), or reject with a reason the rider sees. */
export async function answerCheckinReview(
  run: string,
  approve: boolean,
  reason?: string,
): Promise<KinApiResult<ReviewAnswer>> {
  const result = await call(() =>
    supabase().rpc('answer_checkin_review', {
      run,
      approve,
      reason: reason?.trim() || undefined,
    }),
  )
  if (!result.ok) return result
  const value = result.value
  if (value === 'approved' || value === 'rejected') return { ok: true, value }
  if (value === 'not_pending') return { ok: true, value: 'notPending' }
  return { ok: false, error: 'unknown' }
}
