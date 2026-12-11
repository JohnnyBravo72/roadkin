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
 * - ride_out, ride_out_members, public_ride_out, request_to_join, leave_ride_out.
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
}

/** A joined rider as ride_out_members gives them. */
export interface MemberRow {
  rider_id: string
  display_name: string
  avatar_path: null
  bike_model: string | null
  status: string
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
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

const DAY = 86_400_000

const FUNCTIONS = [
  'my_ride_outs',
  'post_ride_out',
  'nearby_ride_outs',
  'ride_out',
  'ride_out_members',
  'public_ride_out',
  'request_to_join',
  'leave_ride_out',
]

function json(route: Route, status: number, body: unknown) {
  return route.fulfill({
    status,
    headers: CORS,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })
}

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
  plan_changed_at: null,
  area_lat: 56.93,
  area_lng: 24.29,
  distance_km: withDistance ? ride.distance_km : null,
  my_role: ride.my_role,
  my_plan_confirmed_at: null,
  // The meeting place only for the leader and joined riders, as the database does.
  meeting_name: sees(ride) ? ride.meeting_name : null,
  meeting_lat: sees(ride) ? ride.meeting_lat : null,
  meeting_lng: sees(ride) ? ride.meeting_lng : null,
  kind: ride.kind,
  returns_at: ride.returns_at,
})

/** Whether the signed-in rider can see a ride (private.can_see_ride_out, simplified). */
const visible = (ride: RideRow) =>
  ride.my_role !== null ||
  (ride.status === 'open' && (ride.visibility !== 'kin' || ride.leader_is_kin))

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
  }
  const bikes = options.bikes ?? []
  const byId = (id: unknown) => server.rides.find((ride) => ride.id === id)

  await page.route(`${FAKE_SUPABASE_URL}/**`, async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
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
            .filter((ride) => ride.my_role !== null)
            .sort((a, b) => a.departs_at.localeCompare(b.departs_at))
            .map((ride) => card(ride)),
        )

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
        if (ride.my_role === 'declined') return json(route, 200, 'declined')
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
    })
    server.rides.push(ride)
    return json(route, 200, ride.id)
  })

  return server
}
