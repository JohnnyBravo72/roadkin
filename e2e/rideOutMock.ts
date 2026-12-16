import { randomUUID } from 'node:crypto'
import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import { RIDER } from './supabaseMock'

/**
 * Ride-outs (M5) answered inside the test like Supabase's functions, with the rules of
 * supabase/migrations/*_ride_out_kinds.sql and *_ride_out_feed.sql:
 * - post_ride_out: short rides leave within 14 days, long ones within 60; the planned end comes
 *   after the departure (short: within 24 hours, long: within 15 days); at most 3 upcoming
 *   rides; the bike must be one of the rider's (`bikes`).
 * - my_ride_outs: the rides the rider leads or has a member row on.
 * - nearby_ride_outs: other leaders' open rides, friends' first, then by departure, with the
 *   distance the seed gives (the database measures it from the approximate area: pgTAP
 *   ride_out_feed.test.sql). The tests check what the app sends.
 * - ride_out, ride_out_members, public_ride_out, request_to_join, leave_ride_out. A rider whom
 *   the leader declined, removed or blocked no longer sees the ride (*_ride_outs_live.sql, D74).
 * - my_ride_states: where the rider stands on each ride, for the app to compare (live updates;
 *   tell the app with realtime.rideChanged).
 * - The leader (M5 task 4): answer_request, remove_rider, cancel_ride_out, update_ride_out,
 *   move_meeting_point (a new time or a moved pin is a plan change: every "Got it" is cleared),
 *   and the table read of ride_outs.leader_bike_id. confirm_plan for a joined rider.
 * Register after mockSupabaseAuth and mockKinServer: it answers only these functions.
 */

/** A ride as the database keeps it, with what the signed-in rider's card shows. */
export interface RideRow {
  id: string
  leader_id: string
  leader_name: string
  leader_bike_model: string | null
  /** The leader is the signed-in rider's friend. */
  leader_is_kin: boolean
  /** The leader is findable by name: the link preview shows their first name. */
  leader_findable: boolean
  kind: 'short' | 'long'
  destination_name: string
  departs_at: string
  returns_at: string | null
  meeting_name: string
  meeting_lat: number
  meeting_lng: number
  visibility: string
  pace: string
  max_riders: number
  rider_count: number
  learners_welcome: boolean
  note: string | null
  status: 'open' | 'cancelled'
  /** 'leader', the signed-in rider's member status, or null. */
  my_role: string | null
  /** What the feed says, in whole km from the ride's approximate area. */
  distance_km: number | null
  /** When the time or the meeting point last changed. */
  plan_changed_at: string | null
  /** The signed-in rider's "Got it", when they have joined. */
  my_plan_confirmed_at: string | null
  /** The bike the leader picked (ride_outs.leader_bike_id). */
  leader_bike_id: string | null
  /** The town it starts in or near (D73), for everyone who sees the ride. */
  start_town: string | null
  start_town_near: boolean | null
}

/** A joined rider as ride_out_members gives them. */
export interface MemberRow {
  rider_id: string
  display_name: string
  avatar_path: null
  bike_model: string | null
  status: string
  requested_at: string
  /** Their "Got it" for the current plan. */
  plan_confirmed_at: string | null
  is_kin: boolean
}

/** One call the app made, as it reached the server. */
export interface RideCall {
  fn: string
  url: string
  body: Record<string, unknown>
}

export interface RideOutServer {
  rides: RideRow[]
  /** Riders on each ride (by id) besides the signed-in rider. */
  members: Record<string, MemberRow[]>
  /** Every post_ride_out body, as the app sent it. */
  posts: Record<string, unknown>[]
  /** Every call to one of these functions, with its address and body. */
  calls: RideCall[]
  /** Every update_ride_out body, as the app sent it. */
  updates: Record<string, unknown>[]
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

const DAY = 86_400_000

const FUNCTIONS = [
  'my_ride_outs',
  'my_ride_states',
  'post_ride_out',
  'nearby_ride_outs',
  'ride_out',
  'ride_out_members',
  'public_ride_out',
  'request_to_join',
  'leave_ride_out',
  'confirm_plan',
  'answer_request',
  'remove_rider',
  'cancel_ride_out',
  'update_ride_out',
  'move_meeting_point',
]

function json(route: Route, status: number, body: unknown) {
  return route.fulfill({
    status,
    headers: CORS,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })
}

/**
 * The town the app sent. The database works out "in" or "near" itself (pgTAP start_town.test.sql,
 * and startTown.test.ts for the app); here every sent town is "near".
 */
const startTown = (body: Record<string, unknown>) => ({
  start_town: (body.start_town as string | null | undefined) ?? null,
  start_town_near: body.start_town ? true : null,
})

/** One ride for the seed: the rider's own short ride tomorrow, unless told otherwise. */
export function rideRow(destination: string, extra: Partial<RideRow> = {}): RideRow {
  return {
    id: randomUUID(),
    leader_id: RIDER.id,
    leader_name: 'Mārtiņš Ozols',
    leader_bike_model: 'Honda Africa Twin',
    leader_is_kin: false,
    leader_findable: false,
    kind: 'short',
    destination_name: destination,
    departs_at: new Date(Date.now() + DAY).toISOString(),
    returns_at: null,
    meeting_name: 'Ulbroka fuel',
    meeting_lat: 56.9365,
    meeting_lng: 24.2853,
    visibility: 'nearby',
    pace: 'steady',
    max_riders: 6,
    rider_count: 1,
    learners_welcome: false,
    note: null,
    status: 'open',
    my_role: 'leader',
    distance_km: null,
    plan_changed_at: null,
    my_plan_confirmed_at: null,
    leader_bike_id: null,
    start_town: 'Ulbroka',
    start_town_near: false,
    ...extra,
  }
}

/** A joined rider for the seed. */
export function memberRow(
  rider: { id: string; display_name: string },
  extra: Partial<MemberRow> = {},
): MemberRow {
  return {
    rider_id: rider.id,
    display_name: rider.display_name,
    avatar_path: null,
    bike_model: null,
    status: 'joined',
    requested_at: '2026-12-10T10:00:00Z',
    plan_confirmed_at: '2026-12-10T10:00:00Z',
    is_kin: false,
    ...extra,
  }
}

const sees = (ride: RideRow) => ['leader', 'joined'].includes(ride.my_role ?? '')

const card = (ride: RideRow, withDistance = false) => ({
  id: ride.id,
  leader_id: ride.leader_id,
  leader_name: ride.leader_name,
  leader_avatar_path: null,
  leader_bike_model: ride.leader_bike_model,
  leader_is_kin: ride.leader_is_kin,
  destination_name: ride.destination_name,
  departs_at: ride.departs_at,
  pace: ride.pace,
  max_riders: ride.max_riders,
  rider_count: ride.rider_count,
  learners_welcome: ride.learners_welcome,
  note: ride.note,
  visibility: ride.visibility,
  status: ride.status,
  cancelled_at: null,
  plan_changed_at: ride.plan_changed_at,
  area_lat: 56.93,
  area_lng: 24.29,
  distance_km: withDistance ? ride.distance_km : null,
  my_role: ride.my_role,
  my_plan_confirmed_at: ride.my_role === 'joined' ? ride.my_plan_confirmed_at : null,
  // The meeting place only for the leader and joined riders, as the database does.
  meeting_name: sees(ride) ? ride.meeting_name : null,
  meeting_lat: sees(ride) ? ride.meeting_lat : null,
  meeting_lng: sees(ride) ? ride.meeting_lng : null,
  kind: ride.kind,
  returns_at: ride.returns_at,
  start_town: ride.start_town,
  start_town_near: ride.start_town_near,
})

/** Whether the signed-in rider can see a ride (private.can_see_ride_out, simplified). */
const visible = (ride: RideRow) =>
  ride.my_role !== 'declined' &&
  (ride.my_role !== null ||
    (ride.status === 'open' && (ride.visibility !== 'kin' || ride.leader_is_kin)))

export async function mockRideOutServer(
  page: Page,
  options: {
    rides?: RideRow[]
    members?: Record<string, MemberRow[]>
    bikes?: { id: string; label: string; isMain?: boolean }[]
  } = {},
): Promise<RideOutServer> {
  const server: RideOutServer = {
    rides: [...(options.rides ?? [])],
    members: { ...(options.members ?? {}) },
    posts: [],
    calls: [],
    updates: [],
  }
  const bikes = options.bikes ?? []
  const byId = (id: unknown) => server.rides.find((ride) => ride.id === id)

  await page.route(`${FAKE_SUPABASE_URL}/**`, async (route) => {
    const request = route.request()
    const { pathname, searchParams } = new URL(request.url())

    // The edit form reads the leader's bike for the ride from the table (RLS: the leader's own).
    if (pathname === '/rest/v1/ride_outs') {
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      const id = searchParams.get('id')?.replace(/^eq\./, '')
      const ride = byId(id)
      const rows = ride ? [{ leader_bike_id: ride.leader_bike_id }] : []
      server.calls.push({ fn: 'ride_outs', url: request.url(), body: {} })
      const single = (request.headers()['accept'] ?? '').includes('vnd.pgrst.object')
      return json(route, 200, single ? (rows[0] ?? null) : rows)
    }

    const fn = pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1]
    if (!fn || !FUNCTIONS.includes(fn)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const body = (request.postDataJSON() as Record<string, unknown> | null) ?? {}
    server.calls.push({ fn, url: request.url(), body })

    switch (fn) {
      case 'my_ride_outs':
        return json(
          route,
          200,
          server.rides
            .filter((ride) => ride.my_role !== null && visible(ride))
            .sort((a, b) => a.departs_at.localeCompare(b.departs_at))
            .map((ride) => card(ride)),
        )

      case 'my_ride_states': {
        const riders = (ride: RideRow, status: string) =>
          (server.members[ride.id] ?? [])
            .filter((member) => ride.my_role === 'leader' && member.status === status)
            .map((member) => member.rider_id)
        return json(
          route,
          200,
          server.rides
            .filter((ride) => ride.my_role !== null)
            .filter((ride) => Date.parse(ride.departs_at) > Date.now() - 12 * 3_600_000)
            .map((ride) => ({
              ride_id: ride.id,
              my_status: ride.my_role,
              destination_name: visible(ride) ? ride.destination_name : null,
              departs_at: visible(ride) ? ride.departs_at : null,
              cancelled: visible(ride) ? ride.status === 'cancelled' : null,
              plan_changed_at: visible(ride) ? ride.plan_changed_at : null,
              asking: riders(ride, 'requested'),
              joined: riders(ride, 'joined'),
              declined: riders(ride, 'declined'),
            })),
        )
      }

      case 'nearby_ride_outs':
        return json(
          route,
          200,
          server.rides
            .filter(
              (ride) =>
                ride.leader_id !== RIDER.id &&
                ride.status === 'open' &&
                Date.parse(ride.departs_at) > Date.now() - 30 * 60_000 &&
                visible(ride),
            )
            .sort(
              (a, b) =>
                Number(b.leader_is_kin) - Number(a.leader_is_kin) ||
                a.departs_at.localeCompare(b.departs_at),
            )
            .map((ride) => card(ride, true)),
        )

      case 'ride_out': {
        const ride = byId(body.ride_id)
        return json(route, 200, ride && visible(ride) ? [card(ride)] : [])
      }

      case 'ride_out_members': {
        const ride = byId(body.ride_id)
        if (!ride || !visible(ride)) return json(route, 200, [])
        const mine =
          ride.my_role && ride.my_role !== 'leader'
            ? [
                {
                  ...memberRow({ id: RIDER.id, display_name: 'Mārtiņš Ozols' }),
                  status: ride.my_role,
                },
              ]
            : []
        return json(route, 200, [...(server.members[ride.id] ?? []), ...mine])
      }

      case 'public_ride_out': {
        const ride = byId(body.ride_id)
        if (!ride || ride.visibility !== 'everyone' || ride.status !== 'open') {
          return json(route, 200, [])
        }
        return json(route, 200, [
          {
            id: ride.id,
            leader_first_name: ride.leader_findable ? ride.leader_name.split(' ')[0] : null,
            destination_name: ride.destination_name,
            departs_at: ride.departs_at,
            pace: ride.pace,
            max_riders: ride.max_riders,
            rider_count: ride.rider_count,
            learners_welcome: ride.learners_welcome,
            note: ride.note,
            area_lat: 56.93,
            area_lng: 24.29,
            kind: ride.kind,
            returns_at: ride.returns_at,
            start_town: ride.start_town,
            start_town_near: ride.start_town_near,
          },
        ])
      }

      case 'request_to_join': {
        const ride = byId(body.ride_id)
        if (!ride || !visible(ride) || ride.status !== 'open') return json(route, 200, 'closed')
        const bikeId = (body.bike_id as string | undefined) ?? null
        if (bikeId && !bikes.some((b) => b.id === bikeId)) {
          return json(route, 400, { code: '22023', message: 'ride_out.bike' })
        }
        if (ride.my_role === 'leader') return json(route, 200, 'own')
        if (ride.my_role === 'requested' || ride.my_role === 'joined') {
          return json(route, 200, 'already')
        }
        if (ride.rider_count >= ride.max_riders) return json(route, 200, 'full')
        if (ride.visibility === 'kin' && ride.leader_is_kin) {
          ride.my_role = 'joined'
          ride.rider_count += 1
          return json(route, 200, 'joined')
        }
        ride.my_role = 'requested'
        return json(route, 200, 'requested')
      }

      case 'leave_ride_out': {
        const ride = byId(body.ride_id)
        if (!ride || (ride.my_role !== 'requested' && ride.my_role !== 'joined')) {
          return json(route, 200, false)
        }
        if (ride.my_role === 'joined') ride.rider_count -= 1
        ride.my_role = 'left'
        return json(route, 200, true)
      }

      case 'confirm_plan': {
        const ride = byId(body.ride_id)
        if (!ride || ride.my_role !== 'joined') return json(route, 200, false)
        ride.my_plan_confirmed_at = new Date().toISOString()
        return json(route, 200, true)
      }
    }

    // ---------- the leader's functions: only on the signed-in rider's own ride ----------
    if (fn !== 'post_ride_out') {
      const ride = byId(body.ride_id)
      const refuse = (rule: string, code = '22023') =>
        json(route, 400, { code, message: `ride_out.${rule}` })
      const leads = ride !== undefined && ride.my_role === 'leader'
      const departs = ride ? Date.parse(ride.departs_at) : 0
      const upcoming = leads && ride.status === 'open' && departs > Date.now()
      const planChanged = () => {
        ride!.plan_changed_at = new Date().toISOString()
        for (const member of server.members[ride!.id] ?? []) member.plan_confirmed_at = null
      }
      const memberOf = (riderId: unknown) =>
        (server.members[ride?.id ?? ''] ?? []).find((member) => member.rider_id === riderId)

      switch (fn) {
        case 'answer_request': {
          if (!leads) return refuse('not_found', 'P0002')
          if (!upcoming) return json(route, 200, 'closed')
          const member = memberOf(body.rider_id)
          if (!member || member.status !== 'requested') return json(route, 200, 'not_pending')
          if (!body.accept) {
            member.status = 'declined'
            return json(route, 200, 'declined')
          }
          if (ride.rider_count >= ride.max_riders) return json(route, 200, 'full')
          member.status = 'joined'
          member.plan_confirmed_at = new Date().toISOString()
          ride.rider_count += 1
          return json(route, 200, 'joined')
        }

        case 'remove_rider': {
          if (!leads) return refuse('not_found', 'P0002')
          const member = memberOf(body.rider_id)
          if (!member || !['joined', 'requested'].includes(member.status)) {
            return json(route, 200, false)
          }
          if (member.status === 'joined') ride.rider_count -= 1
          member.status = 'declined'
          member.plan_confirmed_at = null
          return json(route, 200, true)
        }

        case 'cancel_ride_out':
          if (!leads) return refuse('not_found', 'P0002')
          if (!upcoming) return refuse('closed', '55000')
          ride.status = 'cancelled'
          return json(route, 200, null)

        case 'move_meeting_point': {
          if (!leads) return refuse('not_found', 'P0002')
          if (ride.status !== 'open' || departs <= Date.now() - 12 * 3_600_000) {
            return refuse('closed', '55000')
          }
          const name = String(body.meeting_name ?? '').trim()
          if (!name || name.length > 80) return refuse('meeting_name')
          const moved =
            Number(body.meeting_lat) !== ride.meeting_lat ||
            Number(body.meeting_lng) !== ride.meeting_lng
          ride.meeting_name = name
          ride.meeting_lat = Number(body.meeting_lat)
          ride.meeting_lng = Number(body.meeting_lng)
          Object.assign(ride, startTown(body))
          if (moved) planChanged()
          return json(route, 200, null)
        }

        case 'update_ride_out': {
          server.updates.push(body)
          if (!leads) return refuse('not_found', 'P0002')
          if (!upcoming) return refuse('closed', '55000')
          const kind = String(body.kind)
          const newDeparts = Date.parse(String(body.departs_at))
          const returns = body.returns_at ? Date.parse(String(body.returns_at)) : null
          if (kind !== 'short' && kind !== 'long') return refuse('kind')
          if (
            !(newDeparts > Date.now()) ||
            newDeparts > Date.now() + (kind === 'long' ? 60 : 14) * DAY
          ) {
            return refuse('departs_at')
          }
          if (
            returns !== null &&
            (returns <= newDeparts || returns > newDeparts + (kind === 'long' ? 15 * DAY : DAY))
          ) {
            return refuse('returns_at')
          }
          if (Number(body.max_riders) < ride.rider_count) return refuse('max_riders_below_joined')
          const bikeId = (body.bike_id as string | null | undefined) ?? null
          const bike = bikeId ? bikes.find((b) => b.id === bikeId) : bikes.find((b) => b.isMain)
          if (bikeId && !bike) return refuse('bike')
          const timeChanged = newDeparts !== departs
          Object.assign(ride, {
            kind,
            destination_name: String(body.destination_name),
            departs_at: new Date(newDeparts).toISOString(),
            returns_at: returns === null ? null : new Date(returns).toISOString(),
            visibility: String(body.visibility),
            pace: String(body.pace),
            max_riders: Number(body.max_riders),
            learners_welcome: Boolean(body.learners_welcome),
            note: (body.note as string | null) ?? null,
            leader_bike_id: bike?.id ?? null,
            leader_bike_model: bike?.label ?? null,
          })
          if (timeChanged) planChanged()
          return json(route, 200, null)
        }
      }
    }

    // post_ride_out
    server.posts.push(body)
    const refuse = (rule: string) =>
      json(route, 400, { code: '22023', message: `ride_out.${rule}` })
    const kind = (body.kind as string | undefined) ?? 'short'
    const departs = Date.parse(String(body.departs_at))
    const returns = body.returns_at ? Date.parse(String(body.returns_at)) : null
    if (kind !== 'short' && kind !== 'long') return refuse('kind')
    if (!(departs > Date.now()) || departs > Date.now() + (kind === 'long' ? 60 : 14) * DAY) {
      return refuse('departs_at')
    }
    if (
      returns !== null &&
      (returns <= departs || returns > departs + (kind === 'long' ? 15 * DAY : DAY))
    ) {
      return refuse('returns_at')
    }
    const bikeId = (body.bike_id as string | null | undefined) ?? null
    const bike = bikeId ? bikes.find((b) => b.id === bikeId) : bikes.find((b) => b.isMain)
    if (bikeId && !bike) return refuse('bike')
    const upcoming = server.rides.filter(
      (ride) =>
        ride.leader_id === RIDER.id &&
        ride.status === 'open' &&
        Date.parse(ride.departs_at) > Date.now(),
    )
    if (upcoming.length >= 3) return refuse('too_many_upcoming')

    const ride = rideRow(String(body.destination_name), {
      leader_bike_model: bike?.label ?? null,
      kind,
      departs_at: new Date(departs).toISOString(),
      returns_at: returns === null ? null : new Date(returns).toISOString(),
      meeting_name: String(body.meeting_name),
      meeting_lat: Number(body.meeting_lat),
      meeting_lng: Number(body.meeting_lng),
      visibility: String(body.visibility ?? 'nearby'),
      pace: String(body.pace ?? 'steady'),
      max_riders: Number(body.max_riders ?? 6),
      learners_welcome: Boolean(body.learners_welcome),
      note: (body.note as string | null) ?? null,
      ...startTown(body),
    })
    server.rides.push(ride)
    return json(route, 200, ride.id)
  })

  return server
}
