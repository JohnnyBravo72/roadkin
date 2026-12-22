import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'

/**
 * Report (RK-106, RK-223, D74; supabase/migrations/*_reports.sql). The database decides who may
 * report what and keeps the report from everyone but moderators; the reporter only hears it went.
 */
export const REPORT_REASONS = ['spam', 'harassment', 'illegal', 'fake', 'unsafe', 'other'] as const
export type ReportReason = (typeof REPORT_REASONS)[number]

/** 'notFound': it can't be reported (any more), or never could be by this rider. */
export type ReportAnswer = 'sent' | 'dailyLimit' | 'notFound'

const ANSWERS: Record<string, ReportAnswer | undefined> = {
  sent: 'sent',
  daily_limit: 'dailyLimit',
  not_found: 'notFound',
}

/** One report function's answer (also for groups.ts). */
export async function report(
  run: () => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<KinApiResult<ReportAnswer>> {
  const result = await call(run)
  if (!result.ok) return result
  const answer = ANSWERS[String(result.value)]
  return answer ? { ok: true, value: answer } : { ok: false, error: 'unknown' }
}

/** No note: the key is left out, and the database takes null. */
const tidy = (note: string) => note.trim() || undefined

/**
 * A rider whose card the reporter can open: found_with is the @handle or link token they were found
 * with, as for their card (rider_profile), so a rider found that way can be reported too.
 */
export function reportRider(rider: string, reason: ReportReason, note: string, foundWith?: string) {
  return report(() =>
    supabase().rpc('report_rider', { rider, reason, note: tidy(note), found_with: foundWith }),
  )
}

export function reportRideOut(ride: string, reason: ReportReason, note: string) {
  return report(() => supabase().rpc('report_ride_out', { ride, reason, note: tidy(note) }))
}

/** From an inbox entry, whatever it still shows (D74). */
export function reportFromInbox(notification: string, reason: ReportReason, note: string) {
  return report(() =>
    supabase().rpc('report_from_inbox', { notification, reason, note: tidy(note) }),
  )
}

/** 'already': asked before, or not decided yet; 'none': not the rider's entry, or the report is gone. */
export type AskAgainAnswer = 'sent' | 'already' | 'none'

/**
 * The reporter disagrees with what a moderator decided (DSA Art. 16, 20): from the inbox entry
 * that said it, once per report, with an optional note. Staff never learn who asked.
 */
export async function askReportReview(
  notification: string,
  note: string,
): Promise<KinApiResult<AskAgainAnswer>> {
  const result = await call(() =>
    supabase().rpc('ask_report_review', { notification, note: tidy(note) }),
  )
  if (!result.ok) return result
  const answer = result.value
  return answer === 'sent' || answer === 'already' || answer === 'none'
    ? { ok: true, value: answer }
    : { ok: false, error: 'unknown' }
}
