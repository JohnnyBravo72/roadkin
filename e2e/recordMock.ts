import type { Page } from '@playwright/test'
import { ridingRow, type RidingServer } from './ridingMock'

/**
 * Record (M8 task 3) answered inside the test like Supabase's functions. What the server accepts and
 * how it works out the distance: supabase/tests/rides.test.sql. Register after mockRidingServer.
 */
export interface FinishCall {
  ride: string
  bike: string | null
  segments: [number, number, number][][]
  gaps: [number, number][]
  moving_s: number
  ended_by: string
  /** Whose session sent it. */
  by: string
}

export interface RecordServer {
  open: boolean
  /** The rider is on the tester list: open in the Android app only. */
  testersOnly: boolean
  /** Whether still_recording gets an answer. */
  signalsAnswered: boolean
  /** Whether finish_ride does. */
  reachable: boolean
  refuses: boolean
  started: string[]
  signals: number
  finished: FinishCall[]
  discarded: string[]
  /** What the rides table answers, newest first. */
  history: RideRow[]
  /** What friends show of theirs, newest first (rider_rides, rider_ride). */
  friends: FriendRideRow[]
}

export interface FriendRideRow {
  ride_id: string
  rider_id: string
  rode_on: string
  distance_m: number
  bike: string | null
  track: [number, number][][] | null
}

export interface RideRow {
  id: string
  started_at: string
  ended_at: string
  ended_by: string
  distance_m: number
  moving_s: number
  unrecorded_s: number
  gaps: [number, number][] | null
  track_until: string | null
  bikes: { manufacturer: string; model: string } | null
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

export async function mockRecordServer(page: Page, riding: RidingServer): Promise<RecordServer> {
  const server: RecordServer = {
    open: true,
    testersOnly: false,
    signalsAnswered: true,
    reachable: true,
    refuses: false,
    started: [],
    signals: 0,
    finished: [],
    discarded: [],
    history: [],
    friends: [],
  }
  await page.route(
    /\/rest\/v1\/rpc\/(record_open_to_me|record_open_in_app|ride_track|rider_rides|rider_ride|start_ride|still_recording|finish_ride|discard_ride)$/,
    async (route) => {
      const request = route.request()
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      const json = (value: unknown, status = 200) =>
        route.fulfill({
          status,
          headers: CORS,
          contentType: 'application/json',
          body: JSON.stringify(value),
        })
      const fn = new URL(request.url()).pathname.replace('/rest/v1/rpc/', '')
      const body = (request.postDataJSON() ?? {}) as FinishCall
      if (fn === 'record_open_to_me') return json(server.open && !server.testersOnly)
      if (fn === 'record_open_in_app') return json(server.open)
      if (fn === 'ride_track') return json(TRACK)
      if (fn === 'rider_rides') {
        const { rider, skip = 0 } = request.postDataJSON() as { rider: string; skip?: number }
        const theirs = server.friends.filter((ride) => ride.rider_id === rider)
        return json(theirs.slice(skip, skip + 30))
      }
      if (fn === 'rider_ride') {
        return json(server.friends.filter((ride) => ride.ride_id === body.ride))
      }
      if (fn === 'start_ride') {
        server.started.push(body.ride)
        riding.riding = ridingRow({ started_at: new Date().toISOString() })
        return route.fulfill({ status: 204, headers: CORS })
      }
      if (fn === 'still_recording') {
        server.signals++
        return server.signalsAnswered ? json(server.started.includes(body.ride)) : route.abort()
      }
      if (fn === 'discard_ride') {
        server.discarded.push(body.ride)
        server.history = server.history.filter((ride) => ride.id !== body.ride)
        riding.riding = null
        return route.fulfill({ status: 204, headers: CORS })
      }
      if (!server.reachable) return route.abort()
      if (server.refuses) return json({ code: '22023', message: 'ride.track' }, 400)
      const token = request.headers().authorization.split('.')[1]
      const by = (JSON.parse(Buffer.from(token, 'base64url').toString()) as { sub: string }).sub
      server.finished.push({ ...body, by })
      riding.riding = null
      return json(1234)
    },
  )
  await page.route(/\/rest\/v1\/rides\?/, (route) => {
    const query = new URL(route.request().url()).searchParams
    // eq.<id>, or in.(<id>,<id>)
    const ids = query
      .get('id')
      ?.replace(/^(eq\.|in\.\()|\)$/g, '')
      .split(',')
    const before = query.getAll('started_at').find((value) => value.startsWith('lt.'))
    const since = query.getAll('started_at').find((value) => value.startsWith('gte.'))
    const found = server.history.filter(
      (ride) =>
        (!ids || ids.includes(ride.id)) &&
        (!before || Date.parse(ride.started_at) < Date.parse(before.slice(3))) &&
        (!since || Date.parse(ride.started_at) >= Date.parse(since.slice(4))),
    )
    return route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(found.slice(0, Number(query.get('limit') ?? 1000))),
    })
  })
  return server
}

/** A made-up ride in two pieces. */
export const TRACK: [number, number][][] = [
  [
    [24.1, 56.95],
    [24.12, 56.96],
    [24.15, 56.965],
  ],
  [
    [24.2, 56.99],
    [24.22, 57.01],
  ],
]
