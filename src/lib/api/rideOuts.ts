import type { Database } from '../database.types'
import { supabase } from '../supabase'

/**
 * Ride-outs (M5; supabase/migrations/*_ride_outs.sql, *_ride_out_writes.sql and
 * *_ride_out_kinds.sql, docs/ARCHITECTURE.md §5 Ride-outs). Every rule (the time limits, three
 * upcoming rides, whose bike, who sees what) is the database's; this file only asks and turns
 * the answers into the app's words. A rule the database refuses comes back as `ride_out.<rule>`.
 */

export type RideKind = 'short' | 'long'
/** 'group': a group ride (M7 task 10), seen only by the group's members, who join at once. */
export type RideVisibility = 'kin' | 'nearby' | 'everyone' | 'group'
export type RidePace = 'chill' | 'steady' | 'spirited'
/** The reader's part in a ride: they lead it, or their member row's status. */
export type RideRole = 'leader' | 'requested' | 'joined' | 'declined' | 'left'

/** [longitude, latitude], as the map picker gives it. */
export type RidePoint = [number, number]

/** One ride-out as the app shows it. Meeting name and point only for its leader and joined riders. */
export interface RideOut {
  id: string
  /** Empty in a signed-out visitor's link preview. */
  leaderId: string
  /** In the link preview, the first name only, and null unless the leader is findable by name. */
  leaderName: string | null
  leaderAvatarPath: string | null
  /**
   * The leader's bike for this ride ("Manufacturer Model"), only where their Privacy › My bikes
   * lets the reader see it (since M5 task 3).
   */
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
  /** When the time or the meeting point last changed (RK-100); null if never. */
  planChangedAt: string | null
  /** A joined rider's "Got it" for the current plan; null until they tap it (or for others). */
  myPlanConfirmedAt: string | null
  /** From the reader's rounded position to the ride's approximate area, in whole km. */
  distanceKm: number | null
  myRole: RideRole | null
  /**
   * The town the ride starts in, or near (D73), for everyone who can see the ride. Null when no
   * town in the list is within reach.
   */
  startTown: string | null
  startTownNear: boolean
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
  /** The town the leader saw in the form; null: the database works it out. */
  startTown: string | null
  visibility: RideVisibility
  pace: RidePace
  maxRiders: number
  learnersWelcome: boolean
  note: string | null
  /** The bike for this ride; null: the main bike (or none). */
  bikeId: string | null
  /** A group ride's group (task 10); posted only, never changed. */
  groupId?: string | null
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
  | 'maxRidersBelowJoined'
  | 'closed'
  | 'notFound'
  | 'suspended'
  | 'age'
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
  'ride_out.max_riders_below_joined': 'maxRidersBelowJoined',
  // The ride was cancelled or has left (edits, moves and cancelling), or isn't the rider's own.
  'ride_out.closed': 'closed',
  'ride_out.not_found': 'notFound',
  // Posting for a group the rider isn't in (any more): task 10.
  'ride_out.group': 'notFound',
  // The rider's account is suspended (supabase/migrations/*_moderation.sql).
  'account.suspended': 'suspended',
  'account.age': 'age',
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
    visibility: oneOf<RideVisibility>(
      row.visibility,
      ['kin', 'nearby', 'everyone', 'group'],
      'nearby',
    ),
    cancelled: row.status === 'cancelled',
    planChangedAt: row.plan_changed_at,
    myPlanConfirmedAt: row.my_plan_confirmed_at,
    distanceKm: row.distance_km,
    myRole: ROLES.includes(row.my_role as RideRole) ? (row.my_role as RideRole) : null,
    startTown: row.start_town ?? null,
    startTownNear: row.start_town_near ?? false,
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
      start_town: fields.startTown as string,
      group_id: (fields.groupId ?? null) as string,
    })
    if (error) return failure(error)
    return { ok: true, value: data }
  } catch (error) {
    return failure(error)
  }
}

const toRideOuts = (rows: CardRow[] | null) =>
  (rows ?? []).map(toRideOut).filter((ride): ride is RideOut => ride !== null)

/**
 * The rides the rider leads (past and cancelled too, for "Ride again") and the ones they asked to
 * join, joined, were declined from or left (until 12 h after departure), by departure.
 */
export async function myRideOuts(): Promise<RideOutResult<RideOut[]>> {
  try {
    const { data, error } = await supabase().rpc('my_ride_outs')
    if (error) return failure(error)
    return { ok: true, value: toRideOuts(data) }
  } catch (error) {
    return failure(error)
  }
}

/** A position already rounded to about 1 km (nearArea.ts): never the phone's own. */
export interface RoundedPosition {
  lat: number
  lng: number
}

/**
 * Ride-outs near a rounded position (D68): friends' rides first, wherever they meet, then the
 * others whose approximate area is within the radius, by departure. supabase-js posts the
 * position in the request's body, so it is in no address that a server logs; the database
 * measures from each ride's approximate area and stores nothing.
 */
export async function nearbyRideOuts(
  at: RoundedPosition,
  radiusKm = 50,
): Promise<RideOutResult<RideOut[]>> {
  try {
    const { data, error } = await supabase().rpc('nearby_ride_outs', {
      lat: at.lat,
      lng: at.lng,
      radius_km: radiusKm,
    })
    if (error) return failure(error)
    return { ok: true, value: toRideOuts(data) }
  } catch (error) {
    return failure(error)
  }
}

/** One ride as the rider may see it, or null when they can't (any reason looks the same). */
export async function rideOut(rideId: string): Promise<RideOutResult<RideOut | null>> {
  try {
    const { data, error } = await supabase().rpc('ride_out', { ride_id: rideId })
    if (error) return failure(error)
    const row = Array.isArray(data) ? data[0] : data
    return { ok: true, value: row ? toRideOut(row) : null }
  } catch (error) {
    return failure(error)
  }
}

export type RideMemberStatus = 'requested' | 'joined' | 'declined' | 'left'

/** One rider on a ride, as far as the reader may see them. */
export interface RideMember {
  riderId: string
  displayName: string | null
  avatarPath: string | null
  /** Their bike for this ride, only where their Privacy › My bikes allows it. */
  bike: string | null
  status: RideMemberStatus
  /** When they asked (or joined at once). */
  requestedAt: string | null
  /** A joined rider's "Got it" for the current plan; null until they tap it. */
  planConfirmedAt: string | null
  /** Already the reader's friend. */
  isKin: boolean
}

const MEMBER_STATUSES: readonly RideMemberStatus[] = ['requested', 'joined', 'declined', 'left']

/**
 * The riders on a ride whom the reader may see: the leader sees everyone who asked, joined
 * riders each other, anyone else their own row and the joined riders whose profiles they may
 * see anyway. The rest are only counted ("+N riders").
 */
export async function rideOutMembers(rideId: string): Promise<RideOutResult<RideMember[]>> {
  try {
    const { data, error } = await supabase().rpc('ride_out_members', { ride_id: rideId })
    if (error) return failure(error)
    const members = (data ?? []).flatMap((row): RideMember[] =>
      row.rider_id && MEMBER_STATUSES.includes(row.status as RideMemberStatus)
        ? [
            {
              riderId: row.rider_id,
              displayName: row.display_name,
              avatarPath: row.avatar_path,
              bike: row.bike_model,
              status: row.status as RideMemberStatus,
              requestedAt: row.requested_at,
              planConfirmedAt: row.plan_confirmed_at,
              isKin: row.is_kin === true,
            },
          ]
        : [],
    )
    return { ok: true, value: members }
  } catch (error) {
    return failure(error)
  }
}

/**
 * What a signed-out visitor sees of an `everyone` ride opened by its link: the approximate card,
 * with the leader's first name only if the leader is findable by name. Null for any other ride.
 */
export async function publicRideOut(rideId: string): Promise<RideOutResult<RideOut | null>> {
  try {
    const { data, error } = await supabase().rpc('public_ride_out', { ride_id: rideId })
    if (error) return failure(error)
    const row = data?.[0]
    if (!row?.id || !row.departs_at) return { ok: true, value: null }
    return {
      ok: true,
      value: {
        id: row.id,
        leaderId: '',
        leaderName: row.leader_first_name,
        leaderAvatarPath: null,
        leaderBike: null,
        leaderIsKin: false,
        kind: oneOf<RideKind>(row.kind, ['short', 'long'], 'short'),
        destination: row.destination_name ?? '',
        departsAt: row.departs_at,
        returnsAt: row.returns_at,
        pace: oneOf<RidePace>(row.pace, ['chill', 'steady', 'spirited'], 'steady'),
        maxRiders: row.max_riders ?? 0,
        riderCount: row.rider_count ?? 1,
        learnersWelcome: row.learners_welcome ?? false,
        note: row.note,
        visibility: 'everyone',
        cancelled: false,
        planChangedAt: null,
        myPlanConfirmedAt: null,
        distanceKm: null,
        myRole: null,
        startTown: row.start_town ?? null,
        startTownNear: row.start_town_near ?? false,
        meetingName: null,
        meetingPoint: null,
      },
    }
  } catch (error) {
    return failure(error)
  }
}

/** What asking to join did. */
export type JoinResult = 'joined' | 'requested' | 'already' | 'declined' | 'full' | 'own' | 'closed'

const JOIN_RESULTS: readonly JoinResult[] = [
  'joined',
  'requested',
  'already',
  'declined',
  'full',
  'own',
  'closed',
]

/**
 * Asks to join a ride, or joins at once (the leader's friends on a friends-only ride), with the
 * rider's bike for it (null: their main bike).
 */
export async function requestToJoin(
  rideId: string,
  bikeId: string | null,
): Promise<RideOutResult<JoinResult>> {
  try {
    const { data, error } = await supabase().rpc(
      'request_to_join',
      bikeId ? { ride_id: rideId, bike_id: bikeId } : { ride_id: rideId },
    )
    if (error) return failure(error)
    return JOIN_RESULTS.includes(data as JoinResult)
      ? { ok: true, value: data as JoinResult }
      : { ok: false, error: 'unknown' }
  } catch (error) {
    return failure(error)
  }
}

/** Withdraws a request or leaves the ride, before it departs. Whether anything changed. */
export async function leaveRideOut(rideId: string): Promise<RideOutResult<boolean>> {
  try {
    const { data, error } = await supabase().rpc('leave_ride_out', { ride_id: rideId })
    if (error) return failure(error)
    return { ok: true, value: data === true }
  } catch (error) {
    return failure(error)
  }
}

/**
 * "Got it" (RK-100): a joined rider has seen the ride's current time and meeting point. Whether
 * it was saved (false for anyone who isn't on the ride any more).
 */
export async function confirmPlan(rideId: string): Promise<RideOutResult<boolean>> {
  try {
    const { data, error } = await supabase().rpc('confirm_plan', { ride_id: rideId })
    if (error) return failure(error)
    return { ok: true, value: data === true }
  } catch (error) {
    return failure(error)
  }
}

// ---------- the leader (M5 task 4). The database checks that the caller leads the ride. ----------

/**
 * What answering a request did: in, declined (they can't ask again), no place left (the request
 * stays), no longer asking (withdrawn, or answered already), or the ride has left or was cancelled.
 */
export type AnswerResult = 'joined' | 'declined' | 'full' | 'notPending' | 'closed'

const ANSWERS: Record<string, AnswerResult> = {
  joined: 'joined',
  declined: 'declined',
  full: 'full',
  not_pending: 'notPending',
  closed: 'closed',
}

/** Accepts or declines one rider's request to join. */
export async function answerRequest(
  rideId: string,
  riderId: string,
  accept: boolean,
): Promise<RideOutResult<AnswerResult>> {
  try {
    const { data, error } = await supabase().rpc('answer_request', {
      ride_id: rideId,
      rider_id: riderId,
      accept,
    })
    if (error) return failure(error)
    const result = ANSWERS[String(data)]
    return result ? { ok: true, value: result } : { ok: false, error: 'unknown' }
  } catch (error) {
    return failure(error)
  }
}

/**
 * Takes a rider off the ride, at any time (safety: rides for riders nearby or everyone bring
 * strangers). They lose the meeting point and the rider list at once and can't ask again.
 * Whether there was such a rider.
 */
export async function removeRider(
  rideId: string,
  riderId: string,
): Promise<RideOutResult<boolean>> {
  try {
    const { data, error } = await supabase().rpc('remove_rider', {
      ride_id: rideId,
      rider_id: riderId,
    })
    if (error) return failure(error)
    return { ok: true, value: data === true }
  } catch (error) {
    return failure(error)
  }
}

/** Cancels the ride before it leaves. Final; riders on it see it as cancelled. */
export async function cancelRideOut(rideId: string): Promise<RideOutResult<true>> {
  try {
    const { error } = await supabase().rpc('cancel_ride_out', { ride_id: rideId })
    if (error) return failure(error)
    return { ok: true, value: true }
  } catch (error) {
    return failure(error)
  }
}

/**
 * Moves the meeting point or renames it, until 12 h after departure (RK-102). Moving the pin is a
 * plan change: riders who joined see "Plan changed" until they tap "Got it"; a new name or another
 * start town alone is not. startTown: the town the leader saw in the form (D73); null: the
 * database works it out.
 */
export async function moveMeetingPoint(
  rideId: string,
  meetingName: string,
  point: RidePoint,
  startTown: string | null,
): Promise<RideOutResult<true>> {
  try {
    const { error } = await supabase().rpc('move_meeting_point', {
      ride_id: rideId,
      meeting_name: meetingName,
      meeting_lat: point[1],
      meeting_lng: point[0],
      start_town: startTown as string,
    })
    if (error) return failure(error)
    return { ok: true, value: true }
  } catch (error) {
    return failure(error)
  }
}

/**
 * Saves the edit form, until the ride leaves: the details, then the meeting point if its name,
 * pin or start town changed (a function of its own in the database). If the second step fails the first has
 * already been saved; sending the same form again is safe, because the same values change nothing.
 * A new time or a moved pin is a plan change.
 */
export async function editRideOut(
  rideId: string,
  fields: RideOutFields,
  before: {
    meetingName: string | null
    meetingPoint: RidePoint | null
    startTown: string | null
  },
): Promise<RideOutResult<string>> {
  try {
    const { error } = await supabase().rpc('update_ride_out', {
      ride_id: rideId,
      destination_name: fields.destination,
      departs_at: fields.departsAt,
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
  } catch (error) {
    return failure(error)
  }
  const moved =
    fields.meetingName !== before.meetingName ||
    fields.startTown !== before.startTown ||
    fields.meetingPoint[0] !== before.meetingPoint?.[0] ||
    fields.meetingPoint[1] !== before.meetingPoint?.[1]
  if (moved) {
    const result = await moveMeetingPoint(
      rideId,
      fields.meetingName,
      fields.meetingPoint,
      fields.startTown,
    )
    if (!result.ok) return result
  }
  return { ok: true, value: rideId }
}

/**
 * The bike the leader picked for their ride (null: their main bike), for the edit form: the
 * edit sends the whole form, so leaving it out would put the main bike on the ride. Read from the
 * table, whose read rule lets the leader see their own ride.
 */
export async function rideLeaderBikeId(rideId: string): Promise<RideOutResult<string | null>> {
  try {
    const { data, error } = await supabase()
      .from('ride_outs')
      .select('leader_bike_id')
      .eq('id', rideId)
      .maybeSingle()
    if (error) return failure(error)
    return { ok: true, value: data?.leader_bike_id ?? null }
  } catch (error) {
    return failure(error)
  }
}

/** A group's upcoming rides, for its members (task 10): soonest first. */
export async function groupRideOuts(groupId: string): Promise<RideOutResult<RideOut[]>> {
  try {
    const { data, error } = await supabase().rpc('group_ride_outs', { group_id: groupId })
    if (error) return failure(error)
    return {
      ok: true,
      value: (data ?? []).map(toRideOut).filter((ride): ride is RideOut => ride !== null),
    }
  } catch (error) {
    return failure(error)
  }
}
