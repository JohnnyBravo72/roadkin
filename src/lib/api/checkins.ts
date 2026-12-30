import type { BikeImage } from '../image/bikeImage'
import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'

/**
 * Quest check-ins (M10 tasks 1 and 2; supabase/migrations/*_checkins.sql, docs/ARCHITECTURE.md §6).
 * The server decides everything with one reading: whether the rider is there, accurate enough, in
 * order, and within the tries; it keeps only the distance and accuracy, never the position. The
 * app only shows the answer, and sends the photo from its own camera into the 10-minute slot.
 */

export type RunStatus = 'active' | 'completed' | 'abandoned'
export type RunReview = 'none' | 'pending' | 'approved' | 'rejected'
/** A checkpoint as the rider's run stands: checked in (done, or waiting for a check), or its photo. */
export type CheckpointState = 'done' | 'checking' | 'awaitingPhoto'

export interface QuestProgress {
  runId: string
  status: RunStatus
  review: RunReview
  /** When it was completed, for the card. */
  completedAt: string | null
  /** Why a review didn't count the flagged check-ins (M10 task 5). */
  reviewNote: string | null
  /** By checkpoint; a checkpoint not here has no check-in yet. */
  checkpoints: Record<string, CheckpointState>
}

const BUCKET = 'checkin-photos'

/** The rider's quests under way, the last started first, each with how many stops are done. */
export async function myActiveQuests(): Promise<KinApiResult<{ questId: string; done: number }[]>> {
  const result = await call<{ quest_id: string; checkins: { status: string }[] }[]>(() =>
    supabase()
      .from('quest_runs')
      .select('quest_id, checkins(status)')
      .eq('status', 'active')
      .order('started_at', { ascending: false }),
  )
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((run) => ({
      questId: run.quest_id,
      done: run.checkins.filter(({ status }) => status === 'done' || status === 'flagged').length,
    })),
  }
}

/** Whether the rider has ever started a quest, finished ones included. */
export async function startedAnyQuest(): Promise<KinApiResult<boolean>> {
  const result = await call<{ id: string }[]>(() =>
    supabase().from('quest_runs').select('id').limit(1),
  )
  return result.ok ? { ok: true, value: (result.value ?? []).length > 0 } : result
}

/** The rider's own run of a quest, or null before they start it. */
export async function myQuestProgress(
  questId: string,
): Promise<KinApiResult<QuestProgress | null>> {
  const run = await call<{
    id: string
    status: string
    review: string
    completed_at: string | null
    review_note: string | null
  }>(() =>
    supabase()
      .from('quest_runs')
      .select('id, status, review, completed_at, review_note')
      .eq('quest_id', questId)
      .maybeSingle(),
  )
  if (!run.ok) return run
  const row = run.value
  if (!row) return { ok: true, value: null }
  const checkins = await call<{ checkpoint_id: string; status: string; photo_due_by: string }[]>(
    () =>
      supabase()
        .from('checkins')
        .select('checkpoint_id, status, photo_due_by')
        .eq('run_id', row.id)
        .in('status', ['awaiting_photo', 'done', 'flagged']),
  )
  if (!checkins.ok) return checkins
  const checkpoints: Record<string, CheckpointState> = {}
  const now = Date.now()
  for (const one of checkins.value ?? []) {
    // Flagged ones that a review approved count like any other.
    if (one.status === 'done' || (one.status === 'flagged' && row.review === 'approved'))
      checkpoints[one.checkpoint_id] = 'done'
    else if (one.status === 'flagged') checkpoints[one.checkpoint_id] = 'checking'
    else if (new Date(one.photo_due_by).getTime() > now)
      checkpoints[one.checkpoint_id] = 'awaitingPhoto'
  }
  return {
    ok: true,
    value: {
      runId: row.id,
      status: row.status as RunStatus,
      review: row.review as RunReview,
      completedAt: row.completed_at,
      reviewNote: row.review_note,
      checkpoints,
    },
  }
}

/** The server's answer to one reading. */
export type CheckinAnswer =
  | { result: 'ok'; checkin: string; photoDueBy: string; distance: number }
  | { result: 'tooFar'; distance: number }
  | { result: 'poorAccuracy' | 'outOfOrder' | 'already' | 'tooManyTries' | 'closed' }

const ANSWERS: Record<string, Exclude<CheckinAnswer['result'], 'ok' | 'tooFar'>> = {
  poor_accuracy: 'poorAccuracy',
  out_of_order: 'outOfOrder',
  already: 'already',
  too_many_tries: 'tooManyTries',
  closed: 'closed',
}

/** Checks in with one reading of the phone's position. */
export async function startCheckin(
  checkpoint: string,
  at: { lat: number; lng: number; accuracy: number },
): Promise<KinApiResult<CheckinAnswer>> {
  const result = await call(() =>
    supabase().rpc('start_checkin', {
      checkpoint,
      lat: at.lat,
      lng: at.lng,
      accuracy: at.accuracy,
    }),
  )
  if (!result.ok) return result
  const row = result.value?.[0]
  if (!row) return { ok: false, error: 'unknown' }
  if (row.result === 'ok' && row.checkin && row.photo_due_by) {
    return {
      ok: true,
      value: {
        result: 'ok',
        checkin: row.checkin,
        photoDueBy: row.photo_due_by,
        distance: row.distance_m ?? 0,
      },
    }
  }
  if (row.result === 'too_far') {
    return { ok: true, value: { result: 'tooFar', distance: row.distance_m ?? 0 } }
  }
  const answer = ANSWERS[row.result]
  return answer ? { ok: true, value: { result: answer } } : { ok: false, error: 'unknown' }
}

/** Where a check-in's photo goes: the rider's own folder (account deletion relies on it). */
export function checkinPhotoPath(riderId: string, checkin: string, image: BikeImage): string {
  return `${riderId}/${checkin}.${image.extension}`
}

/** Uploads the photo into its slot. A file already there (an earlier try) counts as uploaded. */
export async function uploadCheckinPhoto(
  riderId: string,
  checkin: string,
  image: BikeImage,
): Promise<KinApiResult<'uploaded' | 'late'>> {
  try {
    const { error } = await supabase()
      .storage.from(BUCKET)
      .upload(checkinPhotoPath(riderId, checkin, image), image.blob, {
        contentType: image.blob.type,
        cacheControl: '31536000',
        upsert: false,
      })
    if (!error) return { ok: true, value: 'uploaded' }
    const status = Number(
      (error as { status?: unknown; statusCode?: unknown }).status ??
        (error as { statusCode?: unknown }).statusCode ??
        0,
    )
    if (status === 409 || /already exists|duplicate/i.test(String(error.message))) {
      return { ok: true, value: 'uploaded' }
    }
    // Storage refuses once the slot has closed.
    if (status === 403) return { ok: true, value: 'late' }
    return { ok: false, error: 'unknown' }
  } catch {
    return { ok: false, error: 'network' }
  }
}

export type FinishAnswer = 'done' | 'photoMissing' | 'expired' | 'already' | 'notFound'

const FINISHED: Record<string, FinishAnswer> = {
  done: 'done',
  photo_missing: 'photoMissing',
  expired: 'expired',
  already: 'already',
  not_found: 'notFound',
}

/** The photo is in: the server marks the check-in done. */
export async function finishCheckin(checkin: string): Promise<KinApiResult<FinishAnswer>> {
  const result = await call(() => supabase().rpc('finish_checkin', { checkin }))
  if (!result.ok) return result
  const answer = FINISHED[String(result.value)]
  return answer ? { ok: true, value: answer } : { ok: false, error: 'unknown' }
}

/** A run's check-in photos, the rider's own, with the checkpoint each is from. */
export async function myRunPhotos(
  runId: string,
): Promise<KinApiResult<{ checkpointId: string; path: string }[]>> {
  const result = await call<{ checkpoint_id: string; photo_path: string | null }[]>(() =>
    supabase()
      .from('checkins')
      .select('checkpoint_id, photo_path')
      .eq('run_id', runId)
      .in('status', ['done', 'flagged']),
  )
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).flatMap((row) =>
      row.photo_path ? [{ checkpointId: row.checkpoint_id, path: row.photo_path }] : [],
    ),
  }
}

/** One of the rider's own check-in photos, loaded with their session; null if it is gone. */
export async function downloadCheckinPhoto(path: string): Promise<Blob | null> {
  try {
    const { data } = await supabase().storage.from(BUCKET).download(path)
    return data ?? null
  } catch {
    return null
  }
}
