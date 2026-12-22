import type { Page, WebSocketRoute } from '@playwright/test'

/**
 * A stand-in for Supabase Realtime, answered inside the test (protocol 2.0.0: each text frame
 * is a JSON array [join_ref, ref, topic, event, payload]). It accepts every join, leave and
 * heartbeat, records the joins, and sends the empty 'kin' and 'ride' broadcasts when a test asks
 * for one, as the database's triggers do (supabase/migrations/*_kin_live.sql and
 * *_ride_outs_live.sql). Who may join which topic is the database's rule, tested in
 * supabase/tests/ride_outs_live.test.sql. mockSupabaseAuth sets it up.
 */

type Frame = [string | null, string | null, string, string, Record<string, unknown>]

export interface RealtimeJoin {
  topic: string
  payload: Record<string, unknown>
}

export interface RealtimeMock {
  /** Every channel join, oldest first. Topics carry realtime-js's prefix: 'realtime:rider:<id>'. */
  joins: RealtimeJoin[]
  /** Sends the 'kin' broadcast on a rider's topic. Resolves false if no page has joined it. */
  kinChanged: (riderId: string) => boolean
  /** The same for the 'ride' broadcast. */
  rideChanged: (riderId: string) => boolean
  /** The same for the 'inbox' broadcast. */
  inboxChanged: (riderId: string) => boolean
  /** The same for the 'riding' broadcast. */
  ridingChanged: (riderId: string) => boolean
  /** The same for the 'chat' broadcast (a new or deleted message). */
  chatChanged: (riderId: string) => boolean
  /** An SOS the rider sent or was sent changed (M6 task 6): the empty 'sos' broadcast. */
  sosChanged: (riderId: string) => boolean
  /** The connection breaks, as while a phone sleeps. The app connects again by itself. */
  drop: () => Promise<void>
  /**
   * The server closes a rider's channel but not the connection, as when the sign-in token runs
   * out. Resolves false if no page has joined it.
   */
  close: (riderId: string) => boolean
}

export const riderTopic = (riderId: string) => `realtime:rider:${riderId}`

export async function mockRealtime(page: Page): Promise<RealtimeMock> {
  // Topics joined now, and the socket each was joined on.
  const channels = new Map<string, WebSocketRoute>()
  /** The reference each topic was joined with: the server closes a channel by it. */
  const joinRefs = new Map<string, string | null>()
  const signal =
    (event: 'kin' | 'ride' | 'inbox' | 'riding' | 'chat' | 'sos') => (riderId: string) => {
      const topic = riderTopic(riderId)
      const socket = channels.get(topic)
      if (!socket) return false
      const payload = { type: 'broadcast', event, payload: {} }
      socket.send(JSON.stringify([null, null, topic, 'broadcast', payload] satisfies Frame))
      return true
    }
  const mock: RealtimeMock = {
    joins: [],
    kinChanged: signal('kin'),
    rideChanged: signal('ride'),
    inboxChanged: signal('inbox'),
    ridingChanged: signal('riding'),
    chatChanged: signal('chat'),
    sosChanged: signal('sos'),
    drop: async () => {
      const sockets = new Set(channels.values())
      channels.clear()
      for (const socket of sockets) await socket.close({ code: 1012, reason: 'e2e drop' })
    },
    close: (riderId) => {
      const topic = riderTopic(riderId)
      const socket = channels.get(topic)
      if (!socket) return false
      channels.delete(topic)
      const ref = joinRefs.get(topic) ?? null
      socket.send(JSON.stringify([ref, ref, topic, 'phx_close', {}] satisfies Frame))
      return true
    },
  }

  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (socket) => {
    socket.onMessage((raw) => {
      if (typeof raw !== 'string') return
      const [joinRef, ref, topic, event, payload] = JSON.parse(raw) as Frame
      if (event === 'phx_join') {
        mock.joins.push({ topic, payload })
        channels.set(topic, socket)
        joinRefs.set(topic, joinRef)
      } else if (event === 'phx_leave') {
        channels.delete(topic)
      }
      // Joins, leaves, heartbeats and token updates all succeed.
      const reply = { status: 'ok', response: {} }
      socket.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', reply] satisfies Frame))
    })
    socket.onClose(() => {
      for (const [topic, joinedOn] of channels) if (joinedOn === socket) channels.delete(topic)
    })
  })

  return mock
}
