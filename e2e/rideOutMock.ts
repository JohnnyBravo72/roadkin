import { randomUUID } from 'node:crypto'
import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import { RIDER } from './supabaseMock'

/**
 * Ride-outs (M5) answered inside the test like Supabase's post_ride_out and my_ride_outs, with
 * the rules of supabase/migrations/*_ride_out_kinds.sql: short rides leave within 14 days, long
 * ones within 60; the planned end comes after the departure (short: within 24 hours, long:
 * within 15 days); at most 3 upcoming rides; the bike must be one of the rider's (`bikeIds`).
 * Register after mockSupabaseAuth: it answers only these two functions.
 */

/** A ride as the database keeps it, with what the rider's card shows. */
export interface RideRow {
  id: string
  leader_id: string
  leader_name: string
  leader_bike_model: string | null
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
  my_role: string
}

export interface RideOutServer {
  rides: RideRow[]
  /** Every post_ride_out body, as the app sent it. */
  posts: Record<string, unknown>[]
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

const DAY = 86_400_000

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
    ...extra,
  }
}

const card = (ride: RideRow) => ({
  id: ride.id,
  leader_id: ride.leader_id,
  leader_name: ride.leader_name,
  leader_avatar_path: null,
  leader_bike_model: ride.leader_bike_model,
  leader_is_kin: false,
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
  distance_km: null,
  my_role: ride.my_role,
  my_plan_confirmed_at: null,
  // The meeting place only for the leader and joined riders, as the database does.
  meeting_name: ['leader', 'joined'].includes(ride.my_role) ? ride.meeting_name : null,
  meeting_lat: ['leader', 'joined'].includes(ride.my_role) ? ride.meeting_lat : null,
  meeting_lng: ['leader', 'joined'].includes(ride.my_role) ? ride.meeting_lng : null,
  kind: ride.kind,
  returns_at: ride.returns_at,
})

export async function mockRideOutServer(
  page: Page,
  options: { rides?: RideRow[]; bikes?: { id: string; label: string; isMain?: boolean }[] } = {},
): Promise<RideOutServer> {
  const server: RideOutServer = { rides: [...(options.rides ?? [])], posts: [] }
  const bikes = options.bikes ?? []

  await page.route(`${FAKE_SUPABASE_URL}/**`, async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    if (!/^\/rest\/v1\/rpc\/(my_ride_outs|post_ride_out)$/.test(pathname)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })

    if (pathname.endsWith('/my_ride_outs')) {
      const rows = server.rides
        .filter((ride) => ride.leader_id === RIDER.id || ride.my_role !== 'leader')
        .sort((a, b) => a.departs_at.localeCompare(b.departs_at))
        .map(card)
      return json(route, 200, rows)
    }

    const body = request.postDataJSON() as Record<string, unknown>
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
