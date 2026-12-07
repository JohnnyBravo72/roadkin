import { supabase } from '../supabase'
import { call, failure, type KinApiResult, type KinErrorKey } from './kin'

/**
 * Friends requests, search and Block (M3.3a; supabase/migrations/*_kin_requests.sql and
 * *_kin_live.sql, docs/ARCHITECTURE.md §5). The database applies every rule: who can be found,
 * silent decline (a declined request looks open to its sender), blocks, the limits. The app
 * only shows its answers.
 */

/** Where the signed-in rider stands with a rider. 'blocked': the signed-in rider blocked them. */
export type KinRelationship = 'self' | 'blocked' | 'kin' | 'asksYou' | 'requested' | 'none'

/** One rider as the Friends screens show them. Photo and motorcycle only where allowed. */
export interface RiderCard {
  id: string
  handle: string
  displayName: string | null
  avatarPath: string | null
  bikeModel: string | null
  relationship: KinRelationship
  /** "Add friend" is offered. */
  canRequest: boolean
}

/** A request, incoming or sent. */
export interface KinRequest {
  id: string
  handle: string
  displayName: string | null
  avatarPath: string | null
  bikeModel: string | null
  sentAt: string
  expiresAt: string
}

export interface MyKinRequests {
  incoming: KinRequest[]
  outgoing: KinRequest[]
}

export interface BlockedRider {
  id: string
  handle: string
  displayName: string | null
  avatarPath: string | null
  blockedAt: string
}

/** What sending a request did. */
export type SendResult =
  | {
      result: 'requested' | 'kin' | 'alreadyKin' | 'alreadyRequested' | 'dailyLimit' | 'unavailable'
    }
  | { result: 'wait'; askAgainAt: string }

export type AnswerResult = 'kin' | 'declined' | 'notPending'

export type SearchErrorKey = KinErrorKey | 'tooManySearches' | 'tooShort'

const RELATIONSHIPS: Record<string, KinRelationship> = {
  self: 'self',
  blocked: 'blocked',
  kin: 'kin',
  asks_you: 'asksYou',
  requested: 'requested',
  none: 'none',
}

interface CardRow {
  rider_id: string | null
  handle: string | null
  display_name: string | null
  avatar_path: string | null
  bike_model: string | null
  relationship: string | null
  can_request: boolean | null
}

function toCard(row: CardRow): RiderCard | null {
  if (!row.rider_id || !row.handle) return null
  return {
    id: row.rider_id,
    handle: row.handle,
    displayName: row.display_name,
    avatarPath: row.avatar_path,
    bikeModel: row.bike_model,
    relationship: RELATIONSHIPS[row.relationship ?? ''] ?? 'none',
    canRequest: row.can_request === true,
  }
}

const toCards = (rows: CardRow[] | null) =>
  (rows ?? []).map(toCard).filter((card): card is RiderCard => card !== null)

/** What the rider typed, as the database compares it: trimmed, lower case, no leading @. */
export function handleQuery(text: string): string {
  return text.trim().toLowerCase().replace(/^@/, '')
}

/**
 * Riders by their full @handle, or (for riders who chose Everyone) by the start of their name or
 * handle. 2–60 characters; 60 searches an hour.
 */
export async function searchRiders(
  query: string,
): Promise<{ ok: true; value: RiderCard[] } | { ok: false; error: SearchErrorKey }> {
  try {
    const { data, error } = await supabase().rpc('search_riders', { query })
    if (error) {
      const message = String((error as { message?: unknown }).message)
      if (message === 'kin.too_many_searches') return { ok: false, error: 'tooManySearches' }
      if (message === 'kin.query') return { ok: false, error: 'tooShort' }
      return failure(error)
    }
    return { ok: true, value: toCards(data) }
  } catch (error) {
    return failure(error)
  }
}

/**
 * One rider's card, or null when the rider isn't available to the signed-in rider (a block, or
 * out of reach). foundWith: their full @handle, when that is how the rider found them.
 */
export async function riderProfile(
  riderId: string,
  foundWith?: string,
): Promise<KinApiResult<RiderCard | null>> {
  const answer = await call(() =>
    supabase().rpc(
      'rider_profile',
      foundWith ? { rider: riderId, found_with: foundWith } : { rider: riderId },
    ),
  )
  if (!answer.ok) return answer
  const row = answer.value?.[0]
  return { ok: true, value: row ? toCard(row) : null }
}

/**
 * The rider behind a personal link or QR, or null when it leads nowhere for the signed-in rider
 * (unknown or reset, the rider chose Nobody, a block): all the same to whoever opens it. The
 * token travels in the request's body, never in an address.
 */
export async function riderByLink(token: string): Promise<KinApiResult<RiderCard | null>> {
  const answer = await call(() => supabase().rpc('rider_by_link', { link_token: token }))
  if (!answer.ok) return answer
  const row = answer.value?.[0]
  return { ok: true, value: row ? toCard(row) : null }
}

/** The token of the signed-in rider's own link and QR (made on first use). */
export async function myRiderLink(): Promise<KinApiResult<string>> {
  return tokenFrom(await call(() => supabase().rpc('my_rider_link')))
}

/** Gives the rider a new link and QR; the old ones stop working. */
export async function resetRiderLink(): Promise<KinApiResult<string>> {
  return tokenFrom(await call(() => supabase().rpc('reset_rider_link')))
}

function tokenFrom(answer: KinApiResult<string | null>): KinApiResult<string> {
  if (!answer.ok) return answer
  return answer.value ? { ok: true, value: answer.value } : { ok: false, error: 'unknown' }
}

/** "Riders you've ridden with": co-riders of the last 30 days who aren't friends yet. */
export async function kinSuggestions(): Promise<KinApiResult<RiderCard[]>> {
  const answer = await call(() => supabase().rpc('kin_suggestions'))
  return answer.ok ? { ok: true, value: toCards(answer.value) } : answer
}

const SEND_RESULTS: Record<string, Exclude<SendResult['result'], 'wait'>> = {
  requested: 'requested',
  kin: 'kin',
  already_kin: 'alreadyKin',
  already_requested: 'alreadyRequested',
  daily_limit: 'dailyLimit',
  unavailable: 'unavailable',
}

/** One tap: a request, or friends at once if they had asked first. */
export async function sendKinRequest(
  riderId: string,
  foundWith?: string,
): Promise<KinApiResult<SendResult>> {
  const answer = await call(() =>
    supabase().rpc(
      'send_kin_request',
      foundWith ? { rider: riderId, found_with: foundWith } : { rider: riderId },
    ),
  )
  if (!answer.ok) return answer
  const row = answer.value?.[0]
  if (row?.result === 'wait' && row.ask_again_at) {
    return { ok: true, value: { result: 'wait', askAgainAt: row.ask_again_at } }
  }
  const result = SEND_RESULTS[row?.result ?? '']
  return result ? { ok: true, value: { result } } : { ok: false, error: 'unknown' }
}

const ANSWERS: Record<string, AnswerResult> = {
  kin: 'kin',
  declined: 'declined',
  not_pending: 'notPending',
}

/** Accepts (friends) or declines (the sender is never told) a request waiting for the rider. */
export async function answerKinRequest(
  senderId: string,
  accept: boolean,
): Promise<KinApiResult<AnswerResult>> {
  const answer = await call(() =>
    supabase().rpc('answer_kin_request', { sender: senderId, accept }),
  )
  if (!answer.ok) return answer
  const result = ANSWERS[answer.value ?? '']
  return result ? { ok: true, value: result } : { ok: false, error: 'unknown' }
}

/** Takes back the rider's open request. Resolves false if there was none. */
export async function withdrawKinRequest(riderId: string): Promise<KinApiResult<boolean>> {
  const answer = await call(() => supabase().rpc('withdraw_kin_request', { rider: riderId }))
  return answer.ok ? { ok: true, value: answer.value === true } : answer
}

const toRequest = (row: {
  rider_id: string
  handle: string
  display_name: string | null
  avatar_path: string | null
  bike_model: string | null
  sent_at: string
  expires_at: string
}): KinRequest => ({
  id: row.rider_id,
  handle: row.handle,
  displayName: row.display_name,
  avatarPath: row.avatar_path,
  bikeModel: row.bike_model,
  sentAt: row.sent_at,
  expiresAt: row.expires_at,
})

/** Requests waiting for the rider and the rider's own open ones, newest first. */
export async function myKinRequests(): Promise<KinApiResult<MyKinRequests>> {
  const answer = await call(() => supabase().rpc('my_kin_requests'))
  if (!answer.ok) return answer
  const rows = answer.value ?? []
  return {
    ok: true,
    value: {
      incoming: rows.filter((row) => row.direction === 'incoming').map(toRequest),
      outgoing: rows.filter((row) => row.direction === 'outgoing').map(toRequest),
    },
  }
}

/** Blocks a rider (decision R). Resolves whether the block is new. */
export async function blockRider(riderId: string): Promise<KinApiResult<boolean>> {
  const answer = await call(() => supabase().rpc('block_rider', { rider: riderId }))
  return answer.ok ? { ok: true, value: answer.value === true } : answer
}

/** Lifts a block. Friends and ride places don't come back. */
export async function unblockRider(riderId: string): Promise<KinApiResult<boolean>> {
  const answer = await call(() => supabase().rpc('unblock_rider', { rider: riderId }))
  return answer.ok ? { ok: true, value: answer.value === true } : answer
}

/** The riders the signed-in rider has blocked, newest first. */
export async function myBlockedRiders(): Promise<KinApiResult<BlockedRider[]>> {
  const answer = await call(() => supabase().rpc('my_blocked_riders'))
  if (!answer.ok) return answer
  return {
    ok: true,
    value: (answer.value ?? []).map((row) => ({
      id: row.rider_id,
      handle: row.handle,
      displayName: row.display_name,
      avatarPath: row.avatar_path,
      blockedAt: row.blocked_at,
    })),
  }
}
