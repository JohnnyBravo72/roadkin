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
  /** Whether still_recording gets an answer. */
  signalsAnswered: boolean
  /** Whether finish_ride does. */
  reachable: boolean
  refuses: boolean
  started: string[]
  signals: number
  finished: FinishCall[]
  discarded: string[]
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

export async function mockRecordServer(page: Page, riding: RidingServer): Promise<RecordServer> {
  const server: RecordServer = {
    open: true,
    signalsAnswered: true,
    reachable: true,
    refuses: false,
    started: [],
    signals: 0,
    finished: [],
    discarded: [],
  }
  await page.route(
    /\/rest\/v1\/rpc\/(record_open_to_me|start_ride|still_recording|finish_ride|discard_ride)$/,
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
      if (fn === 'record_open_to_me') return json(server.open)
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
  return server
}
