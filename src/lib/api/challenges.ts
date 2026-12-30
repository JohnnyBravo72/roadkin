import { supabase } from '../supabase'
import { call, failure, type KinApiResult } from './kin'
import { TEXT_LANGUAGES } from './partners'
import { report, type ReportReason } from './reports'
import type { Texts } from './quests'

/**
 * Friend challenges (M11 task 2; supabase/migrations/*_friend_challenges.sql, docs/ARCHITECTURE.md
 * §4). The database decides who may be challenged, what members see of each other (never a
 * decline, never across a block, nothing about time) and who gets the bonus.
 */

export type ChallengeStatus = 'invited' | 'accepted' | 'completed'

export interface ChallengeMember {
  riderId: string
  displayName: string | null
  avatarPath: string | null
  /** Checkpoints done on the quest. */
  done: number
  /** Completed the quest within the challenge's time. */
  completed: boolean
  me: boolean
}

export interface Challenge {
  id: string
  questId: string
  questTitle: Texts
  checkpoints: number
  startsAt: string
  endsAt: string
  /** 'closed' after the deadline. */
  open: boolean
  bonusPoints: number
  myStatus: ChallengeStatus
  /** The signed-in rider made it. */
  mine: boolean
  creatorName: string | null
  /** Those who accepted, alphabetically; empty until the rider accepts. */
  members: ChallengeMember[]
}

/** The deadline choices offered (1–30 days are allowed). */
export const CHALLENGE_DAYS = [3, 7, 14, 30] as const
export const CHALLENGE_MAX_FRIENDS = 10

export type ChallengeError =
  'friends' | 'days' | 'quest' | 'dailyLimit' | 'suspended' | 'age' | 'network' | 'unknown'

const ERRORS: Record<string, ChallengeError> = {
  'challenge.friends': 'friends',
  'challenge.days': 'days',
  'challenge.quest': 'quest',
  'challenge.daily_limit': 'dailyLimit',
}

function refused(error: unknown): ChallengeError {
  const reason = failure(error).error
  return reason === 'staff' ? 'unknown' : reason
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

interface MemberRow {
  rider_id: string
  display_name: string | null
  avatar_path: string | null
  done: number
  completed: boolean
  me: boolean
}

export async function myChallenges(): Promise<KinApiResult<Challenge[]>> {
  const result = await call(() => supabase().rpc('my_challenges'))
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      id: row.id,
      questId: row.quest_id,
      questTitle: texts(row.quest_title),
      checkpoints: row.checkpoints,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      open: row.status === 'open',
      bonusPoints: row.bonus_points,
      myStatus: row.my_status as ChallengeStatus,
      mine: row.mine,
      creatorName: row.creator_name,
      members: ((row.members ?? []) as unknown as MemberRow[]).map((m) => ({
        riderId: m.rider_id,
        displayName: m.display_name,
        avatarPath: m.avatar_path,
        done: m.done,
        completed: m.completed,
        me: m.me,
      })),
    })),
  }
}

/** Challenges these friends to the quest for `days` days; the new challenge's id. */
export async function createChallenge(
  questId: string,
  friendIds: string[],
  days: number,
): Promise<{ ok: true; value: string } | { ok: false; error: ChallengeError }> {
  try {
    const { data, error } = await supabase().rpc('create_challenge', {
      quest: questId,
      friends: friendIds,
      days,
    })
    if (!error && data) return { ok: true, value: data }
    const message = String((error as { message?: unknown } | null)?.message ?? '')
    if (ERRORS[message]) return { ok: false, error: ERRORS[message] }
    return { ok: false, error: refused(error) }
  } catch (error) {
    return { ok: false, error: refused(error) }
  }
}

/** Accepts or declines; 'none' when the invitation is gone (answered, over, or blocked). */
export async function answerChallenge(
  challengeId: string,
  accept: boolean,
): Promise<KinApiResult<'accepted' | 'declined' | 'none'>> {
  const result = await call(() =>
    supabase().rpc('answer_challenge', { challenge: challengeId, accept }),
  )
  if (!result.ok) return result
  const value = result.value
  return { ok: true, value: value === 'accepted' || value === 'declined' ? value : 'none' }
}

export async function leaveChallenge(challengeId: string): Promise<KinApiResult<boolean>> {
  const result = await call(() => supabase().rpc('leave_challenge', { challenge: challengeId }))
  return result.ok ? { ok: true, value: result.value === 'left' } : result
}

/** Reports the challenger, with the quest and the days (report_challenge). */
export function reportChallenge(challengeId: string, reason: ReportReason, note: string) {
  return report(() =>
    supabase().rpc('report_challenge', {
      challenge: challengeId,
      reason,
      note: note.trim() || undefined,
    }),
  )
}
