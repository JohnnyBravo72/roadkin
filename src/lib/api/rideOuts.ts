import type { Database } from '../database.types'
import { supabase } from '../supabase'

/**
 * Ride-outs (M5; supabase/migrations/*_ride_outs.sql, *_ride_out_writes.sql and
 * *_ride_out_kinds.sql, docs/ARCHITECTURE.md §5 Ride-outs). Every rule (the time limits, three
 * upcoming rides, whose bike, who sees what) is the database's; this file only asks and turns
 * the answers into the app's words. A rule the database refuses comes back as `ride_out.<rule>`.
 */

export type RideKind = 'short' | 'long'
export type RideVisibility = 'kin' | 'nearby' | 'everyone'
export type RidePace = 'chill' | 'steady' | 'spirited'
/** The reader's part in a ride: they lead it, or their member row's status. */
export type RideRole = 'leader' | 'requested' | 'joined' | 'declined' | 'left'

/** [longitude, latitude], as the map picker gives it. */
export type RidePoint = [number, number]

/** One ride-out as the app shows it. Meeting name and point only for its leader and joined riders. */
export interface RideOut {
  id: string
  leaderId: string
  leaderName: string | null
  leaderAvatarPath: string | null
  /** The leader's bike for this ride ("Manufacturer Model"), shown to whoever sees the ride. */
  leaderBike: string | null
  leaderIsKin: boolean
  kind: RideKind
  destination: string
  departsAt: string
  /** The planned end: "Back around 14:00" on a short ride, the return date on a long one. */
  returnsAt: string | null
  pace: RidePace
  maxRiders: number
  /** Joined riders and the leader. */
  riderCount: number
  learnersWelcome: boolean
  note: string | null
  visibility: RideVisibility
  cancelled: boolean
  planChangedAt: string | null
  /** From the reader's rounded position to the ride's approximate area, in whole km. */
  distanceKm: number | null
  myRole: RideRole | null
  meetingName: string | null
  meetingPoint: RidePoint | null
}

/** What the posting form sends. Times are ISO strings. */
export interface RideOutFields {
  kind: RideKind
  destination: string
  departsAt: string
  returnsAt: string | null
  meetingName: string
  meetingPoint: RidePoint
  visibility: RideVisibility
  pace: RidePace
  maxRiders: number
  learnersWelcome: boolean
  note: string | null
  /** The bike for this ride; null: the main bike (or none). */
  bikeId: string | null
}

/** What went wrong (keys under rideOut.errors in the language files). */
export type RideOutErrorKey =
  | 'network'
  | 'tooManyUpcoming'
  | 'departsAt'
  | 'returnsAt'
  | 'destination'
  | 'meetingName'
  | 'meetingPoint'
  | 'note'
  | 'maxRiders'
  | 'bike'
  | 'unknown'

export type RideOutResult<T> = { ok: true; value: T } | { ok: false; error: RideOutErrorKey }

const RULES: Record<string, RideOutErrorKey> = {
  'ride_out.too_many_upcoming': 'tooManyUpcoming',
  'ride_out.departs_at': 'departsAt',
  'ride_out.returns_at': 'returnsAt',
  'ride_out.destination': 'destination',
  'ride_out.meeting_name': 'meetingName',
  'ride_out.meeting_point': 'meetingPoint',
  'ride_out.note': 'note',
  'ride_out.max_riders': 'maxRiders',
  'ride_out.bike': 'bike',
}

function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  if (error instanceof TypeError) return true
  const text = String((error as { message?: unknown } | null)?.message ?? '')
  return /failed to fetch|networkerror|load failed|network request failed/i.test(text)
}

function failure(error: unknown): { ok: false; error: RideOutErrorKey } {
  if (isNetworkError(error)) return { ok: false, error: 'network' }
  const message = String((error as { message?: unknown } | null)?.message ?? '')
  return { ok: false, error: RULES[message] ?? 'unknown' }
}

type CardRow = Database['public']['CompositeTypes']['ride_out_card']

const ROLES: readonly RideRole[] = ['leader', 'requested', 'joined', 'declined', 'left']

function oneOf<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback
}

function toRideOut(row: CardRow): RideOut | null {
  if (!row.id || !row.leader_id || !row.departs_at) return null
  return {
    id: row.id,
    leaderId: row.leader_id,
    leaderName: row.leader_name,
    leaderAvatarPath: row.leader_avatar_path,
    leaderBike: row.leader_bike_model,
    leaderIsKin: row.leader_is_kin ?? false,
    kind: oneOf<RideKind>(row.kind, ['short', 'long'], 'short'),
    destination: row.destination_name ?? '',
    departsAt: row.departs_at,
    returnsAt: row.returns_at,
    pace: oneOf<RidePace>(row.pace, ['chill', 'steady', 'spirited'], 'steady'),
    maxRiders: row.max_riders ?? 0,
    riderCount: row.rider_count ?? 1,
    learnersWelcome: row.learners_welcome ?? false,
    note: row.note,
    visibility: oneOf<RideVisibility>(row.visibility, ['kin', 'nearby', 'everyone'], 'nearby'),
    cancelled: row.status === 'cancelled',
    planChangedAt: row.plan_changed_at,
    distanceKm: row.distance_km,
    myRole: ROLES.includes(row.my_role as RideRole) ? (row.my_role as RideRole) : null,
    meetingName: row.meeting_name,
    meetingPoint:
      row.meeting_lng !== null && row.meeting_lat !== null
        ? [row.meeting_lng, row.meeting_lat]
        : null,
  }
}

/** Posts a ride-out; its id. */
export async function postRideOut(fields: RideOutFields): Promise<RideOutResult<string>> {
  try {
    const { data, error } = await supabase().rpc('post_ride_out', {
      destination_name: fields.destination,
      departs_at: fields.departsAt,
      meeting_name: fields.meetingName,
      meeting_lat: fields.meetingPoint[1],
      meeting_lng: fields.meetingPoint[0],
      visibility: fields.visibility,
      pace: fields.pace,
      max_riders: fields.maxRiders,
      learners_welcome: fields.learnersWelcome,
      // The generated types don't know that these take null.
      note: fields.note as string,
      kind: fields.kind,
      returns_at: fields.returnsAt as string,
      bike_id: fields.bikeId as string,
    })
    if (error) return failure(error)
    return { ok: true, value: data }
  } catch (error) {
    return failure(error)
  }
}

/**
 * The rides the rider leads (past and cancelled too, for "Ride again") and the ones they asked to
 * join, joined, were declined from or left (until 12 h after departure), by departure.
 */
export async function myRideOuts(): Promise<RideOutResult<RideOut[]>> {
  try {
    const { data, error } = await supabase().rpc('my_ride_outs')
    if (error) return failure(error)
    return {
      ok: true,
      value: (data ?? []).map(toRideOut).filter((ride): ride is RideOut => ride !== null),
    }
  } catch (error) {
    return failure(error)
  }
}
