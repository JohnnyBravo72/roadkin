import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import { uploadedFile, type StoredFile } from './profileMock'
import { RIDER } from './supabaseMock'

/**
 * Quest check-ins (M10 task 2) answered inside the test like the database. What is decided (the
 * distance, accuracy, order, tries, the photo's slot) is the database's own rule
 * (supabase/tests/checkins.test.sql); this keeps just enough for the screens: the rider's run, its
 * check-ins and the uploaded photos. Every call is recorded. Register after mockSupabaseAuth.
 */
export interface CheckinRow {
  id: string
  checkpoint_id: string
  status: 'awaiting_photo' | 'done' | 'flagged'
  photo_due_by: string
}

export interface CheckinServer {
  run: { id: string; status: 'active' | 'completed' | 'abandoned'; review: string } | null
  checkins: CheckinRow[]
  files: Map<string, StoredFile>
  calls: { fn: string; body: Record<string, unknown> }[]
  /** What start_checkin answers next instead of ok, e.g. { result: 'too_far', distance_m: 340 }. */
  next: { result: string; distance_m?: number } | null
  /** The quest's checkpoints: the run completes when all of them are done. */
  checkpoints: string[]
  /** What the completed quest paid (M10 task 3): its points, fewer when the day's 1 000 was full. */
  paid: number
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

export async function mockCheckinServer(
  page: Page,
  init: { checkpoints: string[]; done?: string[] },
): Promise<CheckinServer> {
  const later = new Date(Date.now() + 10 * 60_000).toISOString()
  const server: CheckinServer = {
    run: init.done?.length ? { id: 'run-1', status: 'active', review: 'none' } : null,
    checkins: (init.done ?? []).map((checkpoint, i) => ({
      id: `00000000-0000-4000-8000-00000000d${String(i).padStart(3, '0')}`,
      checkpoint_id: checkpoint,
      status: 'done',
      photo_due_by: later,
    })),
    files: new Map(),
    calls: [],
    next: null,
    checkpoints: init.checkpoints,
    paid: 150,
  }
  let nextId = 1
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({
      status,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })

  await page.route(
    /\/(rest\/v1\/(quest_runs|checkins|points_ledger|rpc\/(start_checkin|finish_checkin))|storage\/v1\/object\/checkin-photos\/.+)(\?.*)?$/,
    (route) => {
      const request = route.request()
      if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      const { pathname } = new URL(request.url())
      const one = (request.headers()['accept'] ?? '').includes('vnd.pgrst.object')

      if (pathname === '/rest/v1/quest_runs') return json(route, one ? server.run : [server.run])
      if (pathname === '/rest/v1/checkins') return json(route, server.checkins)
      if (pathname === '/rest/v1/points_ledger') {
        return json(route, server.run?.status === 'completed' ? { amount: server.paid } : null)
      }

      if (pathname.startsWith('/storage/v1/object/checkin-photos/')) {
        const path = decodeURIComponent(pathname.replace('/storage/v1/object/checkin-photos/', ''))
        const own = new RegExp(`^${RIDER.id}/([0-9a-f-]{36})\\.(webp|jpg)$`).exec(path)
        const checkin = own && server.checkins.find((row) => row.id === own[1])
        if (!checkin || checkin.status !== 'awaiting_photo') {
          return json(
            route,
            { statusCode: '403', message: 'new row violates row-level security policy' },
            400,
          )
        }
        server.files.set(path, uploadedFile(request))
        return json(route, { Key: `checkin-photos/${path}` })
      }

      const body = (request.postDataJSON() ?? {}) as Record<string, unknown>
      const fn = pathname.replace('/rest/v1/rpc/', '')
      server.calls.push({ fn, body })
      if (fn === 'start_checkin') {
        if (server.next) {
          const answer = server.next
          server.next = null
          return json(route, [{ checkin: null, photo_due_by: null, distance_m: null, ...answer }])
        }
        server.run ??= { id: 'run-1', status: 'active', review: 'none' }
        const id = `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`
        const due = new Date(Date.now() + 10 * 60_000).toISOString()
        server.checkins.push({
          id,
          checkpoint_id: String(body.checkpoint),
          status: 'awaiting_photo',
          photo_due_by: due,
        })
        return json(route, [{ result: 'ok', checkin: id, photo_due_by: due, distance_m: 8 }])
      }
      // finish_checkin
      const checkin = server.checkins.find((row) => row.id === body.checkin)
      if (!checkin) return json(route, 'not_found')
      const photo = [...server.files.keys()].some((path) => path.includes(checkin.id))
      if (!photo) return json(route, 'photo_missing')
      checkin.status = 'done'
      const done = new Set(
        server.checkins.filter((row) => row.status === 'done').map((row) => row.checkpoint_id),
      )
      if (server.run && server.checkpoints.every((cp) => done.has(cp))) {
        server.run.status = 'completed'
      }
      return json(route, 'done')
    },
  )
  return server
}
