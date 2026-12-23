import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'

/**
 * SOS to the friends a rider picked (M6 task 6, RK-087, RK-201, RK-210; the project owner's rules
 * of 22 Dec 2026; supabase/migrations/*_sos_friends.sql, docs/ARCHITECTURE.md §6). The database
 * decides who gets an SOS and who reads its place: the picked friends who haven't said no, never
 * across a block, the place only while it is active. The app only asks and shows.
 */

/** A friend the rider picked for their SOS. */
export interface SosPick {
  friendId: string
  pickedAt: string
  /** The friend said no: only they can undo it. */
  optedOut: boolean
}

export async function mySosPicks(): Promise<KinApiResult<SosPick[]>> {
  const result = await call(() =>
    supabase().from('sos_friends').select('friend_id, created_at, opted_out_at'),
  )
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      friendId: row.friend_id,
      pickedAt: row.created_at,
      optedOut: row.opted_out_at !== null,
    })),
  }
}

/** 'optedOut': they said no, and only they can undo it; 'limit': 20 picked already. */
export type AddSosFriendAnswer = 'added' | 'already' | 'optedOut' | 'limit' | 'notFound'

export async function addSosFriend(friendId: string): Promise<KinApiResult<AddSosFriendAnswer>> {
  const result = await call(() => supabase().rpc('add_sos_friend', { friend: friendId }))
  if (!result.ok) return result
  const answers: Record<string, AddSosFriendAnswer> = {
    added: 'added',
    already: 'already',
    opted_out: 'optedOut',
    limit: 'limit',
    not_found: 'notFound',
  }
  const answer = answers[String(result.value)]
  return answer ? { ok: true, value: answer } : { ok: false, error: 'unknown' }
}

/** False for one who said no: they stay on the list. */
export async function removeSosFriend(friendId: string): Promise<KinApiResult<boolean>> {
  const result = await call(() => supabase().rpc('remove_sos_friend', { friend: friendId }))
  return result.ok ? { ok: true, value: result.value === true } : result
}

/** A rider who picked the signed-in one for their SOS. */
export interface SosRider {
  riderId: string
  displayName: string | null
  avatarPath: string | null
  pickedAt: string
  optedOut: boolean
  /** Whether I picked them back (D82): not yet, yes, or yes and they said no to mine. */
  myPick: 'none' | 'picked' | 'saidNo'
}

export async function mySosRiders(): Promise<KinApiResult<SosRider[]>> {
  const result = await call(() => supabase().rpc('my_sos_riders'))
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      riderId: row.rider_id,
      displayName: row.display_name,
      avatarPath: row.avatar_path,
      pickedAt: row.picked_at,
      optedOut: row.opted_out === true,
      myPick: row.my_pick === 'picked' ? 'picked' : row.my_pick === 'said_no' ? 'saidNo' : 'none',
    })),
  }
}

export async function optOutOfSos(riderId: string): Promise<KinApiResult<'done' | 'notFound'>> {
  const result = await call(() => supabase().rpc('opt_out_of_sos', { rider: riderId }))
  if (!result.ok) return result
  return { ok: true, value: result.value === 'done' ? 'done' : 'notFound' }
}

export async function undoSosOptOut(riderId: string): Promise<KinApiResult<'done' | 'notFound'>> {
  const result = await call(() => supabase().rpc('undo_sos_opt_out', { rider: riderId }))
  if (!result.ok) return result
  return { ok: true, value: result.value === 'done' ? 'done' : 'notFound' }
}

export type SosCategory = 'accident' | 'breakdown' | 'outOfFuel' | 'other'

const TO_DB: Record<SosCategory, string> = {
  accident: 'accident',
  breakdown: 'breakdown',
  outOfFuel: 'out_of_fuel',
  other: 'other',
}
const FROM_DB: Record<string, SosCategory> = {
  accident: 'accident',
  breakdown: 'breakdown',
  out_of_fuel: 'outOfFuel',
  other: 'other',
}

export interface HelpAsked {
  category: SosCategory
  someoneHurt: boolean
  lat: number
  lng: number
  accuracyM: number
  plusCode: string | null
  /** Ticked for this request (D19); they are written to once email is set up (task 1). */
  toContacts: boolean
}

/** Sends the SOS, or brings the active one up to date. Answers its id. */
export async function requestHelp(asked: HelpAsked): Promise<KinApiResult<string>> {
  const result = await call(() =>
    supabase().rpc('request_help', {
      category: TO_DB[asked.category],
      someone_hurt: asked.someoneHurt,
      lat: asked.lat,
      lng: asked.lng,
      accuracy: Math.min(10000, Math.max(0, Math.round(asked.accuracyM))),
      plus_code: asked.plusCode ?? undefined,
      to_contacts: asked.toContacts,
    }),
  )
  if (!result.ok) return result
  return typeof result.value === 'string'
    ? { ok: true, value: result.value }
    : { ok: false, error: 'unknown' }
}

export type SosStatus = 'active' | 'ok' | 'expired'

/** The sender's SOS: how many friends it went to, and how many phones it really reached (D77). */
export interface MySos {
  id: string
  category: SosCategory
  urgent: boolean
  status: SosStatus
  at: string
  endedAt: string | null
  toContacts: boolean
  friends: number
  phones: number
}

const status = (value: string): SosStatus =>
  value === 'ok' ? 'ok' : value === 'expired' ? 'expired' : 'active'

export async function mySos(): Promise<KinApiResult<MySos | null>> {
  const result = await call(() => supabase().rpc('my_sos'))
  if (!result.ok) return result
  const row = result.value?.[0]
  if (!row) return { ok: true, value: null }
  return {
    ok: true,
    value: {
      id: row.id,
      category: FROM_DB[row.category] ?? 'other',
      urgent: row.urgent === true,
      status: status(row.status),
      at: row.created_at,
      endedAt: row.ended_at,
      toContacts: row.to_contacts === true,
      friends: row.friends ?? 0,
      phones: row.phones ?? 0,
    },
  }
}

/** A friend's answer: "Jānis is coming, about 15 min". */
export interface SosAnswer {
  riderId: string
  name: string | null
  answer: 'coming' | 'cantHelp'
  etaMin: number | null
  at: string
}

export async function sosAnswers(sosId: string): Promise<KinApiResult<SosAnswer[]>> {
  const result = await call(() => supabase().rpc('sos_answers', { sos: sosId }))
  if (!result.ok) return result
  return {
    ok: true,
    value: (result.value ?? []).map((row) => ({
      riderId: row.rider_id,
      name: row.display_name,
      answer: row.answer === 'coming' ? 'coming' : 'cantHelp',
      etaMin: row.eta_min,
      at: row.answered_at,
    })),
  }
}

/** What a friend it reached sees. The place only while it is active. */
export interface HelpRequest {
  id: string
  riderId: string
  name: string | null
  avatarPath: string | null
  bikeModel: string | null
  category: SosCategory
  urgent: boolean
  status: SosStatus
  place: { lat: number; lng: number; accuracyM: number | null; plusCode: string | null } | null
  at: string
  endedAt: string | null
  myAnswer: 'coming' | 'cantHelp' | null
  myEtaMin: number | null
}

/** Null when it isn't the rider's to read: never sent to them, or a block. */
export async function helpRequest(sosId: string): Promise<KinApiResult<HelpRequest | null>> {
  const result = await call(() => supabase().rpc('help_request', { sos: sosId }))
  if (!result.ok) return result
  const row = result.value?.[0]
  if (!row) return { ok: true, value: null }
  return {
    ok: true,
    value: {
      id: row.id,
      riderId: row.rider_id,
      name: row.display_name,
      avatarPath: row.avatar_path,
      bikeModel: row.bike_model,
      category: FROM_DB[row.category] ?? 'other',
      urgent: row.urgent === true,
      status: status(row.status),
      place:
        row.lat !== null && row.lng !== null
          ? { lat: row.lat, lng: row.lng, accuracyM: row.accuracy_m, plusCode: row.plus_code }
          : null,
      at: row.created_at,
      endedAt: row.ended_at,
      myAnswer: row.my_answer === 'coming' ? 'coming' : row.my_answer ? 'cantHelp' : null,
      myEtaMin: row.my_eta_min,
    },
  }
}

export async function answerHelpRequest(
  sosId: string,
  answer: 'coming' | 'cantHelp',
  etaMin: number | null = null,
): Promise<KinApiResult<'done' | 'ended' | 'notFound'>> {
  const result = await call(() =>
    supabase().rpc('answer_help_request', {
      sos: sosId,
      answer: answer === 'coming' ? 'coming' : 'cant_help',
      eta_min: answer === 'coming' && etaMin !== null ? etaMin : undefined,
    }),
  )
  if (!result.ok) return result
  const value = result.value
  return value === 'done' || value === 'ended'
    ? { ok: true, value }
    : { ok: true, value: 'notFound' }
}

/** I'm OK. 'none': nothing was active. */
export async function endSos(): Promise<KinApiResult<'ended' | 'none'>> {
  const result = await call(() => supabase().rpc('end_sos'))
  if (!result.ok) return result
  return { ok: true, value: result.value === 'ended' ? 'ended' : 'none' }
}
