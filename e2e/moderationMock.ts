import type { Page, Route } from '@playwright/test'
import { codeLevel } from './adminMock'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import type { StoredFile } from './profileMock'

/**
 * Moderation (M7 tasks 4 and 5) answered inside the test like Supabase: the queue and the running
 * suspensions answer only a session with the second factor, as the database does
 * (supabase/tests/moderation_queue.test.sql); every call is recorded. `mine` is the signed-in
 * rider's own suspension (my_suspension). Register after mockSupabaseAuth.
 */
export interface QueueRow {
  id: string
  created_at: string
  context: 'profile' | 'ride_out' | 'group' | 'message'
  context_id: string | null
  reason: string
  note: string | null
  evidence: Record<string, unknown>
  rider_id: string
  display_name: string | null
  handle: string | null
  open_reports: number
  handled_reports: number
  suspensions: number
  suspended: boolean
  suspended_until: string | null
}

export interface SuspensionRow {
  id: string
  rider_id: string
  display_name: string | null
  handle: string | null
  from_at: string
  until: string | null
  reason: string
  mine: boolean
  review_asked_at: string | null
  review_note: string | null
  review_answer: 'kept' | 'lifted' | null
}

export interface MySuspensionRow {
  reason: string
  until: string | null
  from_at: string
  review_asked_at: string | null
  review_answer: 'kept' | 'lifted' | null
}

/** A group reset whose owner asked for a review (task 9). */
export interface ResetRow {
  id: string
  group_id: string
  group_name: string
  part: 'name' | 'description' | 'photo'
  before: string | null
  reason: string
  created_at: string
  review_asked_at: string
  review_note: string | null
  mine: boolean
}

/** A deleted message whose writer asked for a review (task 12, part 3). */
export interface RemovalRow {
  id: string
  group_name: string | null
  rider_id: string
  display_name: string | null
  handle: string | null
  body: string | null
  reason: string
  created_at: string
  review_asked_at: string
  review_note: string | null
  mine: boolean
  /** A removed photo, and its report (M9b, D83). */
  kind?: 'text' | 'pin' | 'photo'
  report_id?: string | null
}

export interface ModerationServer {
  reports: QueueRow[]
  suspensions: SuspensionRow[]
  mine: MySuspensionRow | null
  resets: ResetRow[]
  removals: RemovalRow[]
  /** The photo each report holds (M9b task 6), and the chat-photos files behind its links. */
  photos: Record<string, string>
  /** Quests waiting for a check of their flagged check-ins (M10 task 5), as the queue gives them. */
  checkinReviews: Record<string, unknown>[]
  /** The moderator's own quests that nobody else can review (D92). */
  stuck: Record<string, unknown>[]
  /** Each flagged check-in's photo, by check-in, behind the same 60-second links. */
  checkinPhotos: Record<string, string>
  /** The reports whose photo was opened (the reported-photo Edge Function), in order. */
  opened: string[]
  files: Map<string, StoredFile>
  downloads: string[]
  calls: { fn: string; body: Record<string, unknown> }[]
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

const FUNCTIONS = [
  'moderation_queue',
  'moderation_suspensions',
  'moderate',
  'answer_review',
  'lift_suspension',
  'my_suspension',
  'ask_review',
  'reset_group_detail',
  'moderation_group_resets',
  'answer_group_reset_review',
  'delete_reported_message',
  'moderation_message_removals',
  'answer_message_removal_review',
  'checkin_review_queue',
  'answer_checkin_review',
  'checkin_reviews_stuck',
]

export async function mockModerationServer(
  page: Page,
  init: Partial<Omit<ModerationServer, 'calls' | 'files' | 'downloads' | 'opened'>> & {
    files?: Iterable<[string, StoredFile]>
  } = {},
): Promise<ModerationServer> {
  const server: ModerationServer = {
    // Copies (F13): the handlers below change rows in place, and a test's fixtures are shared
    // with the next test in the same worker.
    reports: (init.reports ?? []).map((row) => ({ ...row })),
    suspensions: (init.suspensions ?? []).map((row) => ({ ...row })),
    mine: init.mine ? { ...init.mine } : null,
    resets: (init.resets ?? []).map((row) => ({ ...row })),
    removals: (init.removals ?? []).map((row) => ({ ...row })),
    photos: { ...init.photos },
    checkinReviews: structuredClone(init.checkinReviews ?? []),
    stuck: init.stuck ?? [],
    checkinPhotos: { ...init.checkinPhotos },
    opened: [],
    files: new Map(init.files ?? []),
    downloads: [],
    calls: [],
  }
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({
      status,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })

  await page.route(new RegExp(`/rest/v1/rpc/(${FUNCTIONS.join('|')})$`), (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const fn = new URL(request.url()).pathname.replace('/rest/v1/rpc/', '')
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>
    server.calls.push({ fn, body })
    const level = codeLevel(request.headers().authorization)
    const forbidden = () =>
      json(
        route,
        { code: '42501', message: 'moderation.forbidden', details: null, hint: null },
        403,
      )

    switch (fn) {
      case 'my_suspension':
        return json(route, server.mine ? [server.mine] : [])
      case 'ask_review': {
        if (!server.mine) return json(route, 'none')
        if (server.mine.review_asked_at) return json(route, 'already')
        server.mine = { ...server.mine, review_asked_at: new Date().toISOString() }
        return json(route, 'sent')
      }
    }
    if (level !== 'aal2') return forbidden()
    switch (fn) {
      case 'moderation_queue':
        return json(route, server.reports)
      case 'moderation_suspensions':
        return json(route, server.suspensions)
      case 'moderate': {
        const report = server.reports.find((r) => r.id === body.report)
        if (!report) return json(route, 'not_open')
        server.reports = server.reports.filter((r) => r !== report)
        if (body.action === 'suspend') {
          const days = typeof body.days === 'number' ? body.days : null
          server.suspensions.unshift({
            id: `s-${report.id}`,
            rider_id: report.rider_id,
            display_name: report.display_name,
            handle: report.handle,
            from_at: new Date().toISOString(),
            until: days ? new Date(Date.now() + days * 86_400_000).toISOString() : null,
            reason: String(body.reason),
            mine: true,
            review_asked_at: null,
            review_note: null,
            review_answer: null,
          })
        }
        return json(route, 'done')
      }
      case 'answer_review': {
        const suspension = server.suspensions.find((s) => s.id === body.suspension)
        if (!suspension?.review_asked_at || suspension.review_answer)
          return json(route, 'not_waiting')
        if (body.lift) server.suspensions = server.suspensions.filter((s) => s !== suspension)
        else suspension.review_answer = 'kept'
        return json(route, 'done')
      }
      case 'reset_group_detail': {
        const report = server.reports.find((r) => r.id === body.report)
        if (!report) return json(route, 'not_open')
        server.reports = server.reports.filter((r) => r !== report)
        return json(route, 'done')
      }
      case 'moderation_group_resets':
        return json(route, server.resets)
      case 'answer_group_reset_review': {
        const reset = server.resets.find((r) => r.id === body.reset)
        if (!reset) return json(route, 'not_asked')
        server.resets = server.resets.filter((r) => r !== reset)
        return json(route, body.restore ? 'restored' : 'kept')
      }
      case 'delete_reported_message': {
        const report = server.reports.find((r) => r.id === body.report)
        if (!report) return json(route, 'not_open')
        server.reports = server.reports.filter((r) => r !== report)
        return json(route, 'done')
      }
      case 'moderation_message_removals':
        return json(route, server.removals)
      case 'answer_message_removal_review': {
        const removal = server.removals.find((r) => r.id === body.removal)
        if (!removal) return json(route, 'not_asked')
        server.removals = server.removals.filter((r) => r !== removal)
        return json(route, body.restore ? 'restored' : 'kept')
      }
      case 'checkin_review_queue':
        return json(route, server.checkinReviews)
      case 'checkin_reviews_stuck':
        return json(route, server.stuck)
      case 'answer_checkin_review': {
        const review = server.checkinReviews.find((r) => r.run_id === body.run)
        if (!review) return json(route, 'not_pending')
        if (!body.approve && !String(body.reason ?? '').trim()) {
          return json(route, { code: '22023', message: 'moderation.reason' }, 400)
        }
        server.checkinReviews = server.checkinReviews.filter((r) => r !== review)
        return json(route, body.approve ? 'approved' : 'rejected')
      }
      case 'lift_suspension': {
        const before = server.suspensions.length
        server.suspensions = server.suspensions.filter((s) => s.rider_id !== body.rider)
        return json(route, server.suspensions.length < before)
      }
    }
    return route.fallback()
  })

  // The reported-photo Edge Function: a moderator with the code gets a 60-second link to the photo
  // a report holds (the database's rules: supabase/tests/reported_photos.test.sql).
  await page.route(/\/functions\/v1\/reported-photo$/, (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    if (codeLevel(request.headers().authorization) !== 'aal2')
      return json(route, { error: 'forbidden' }, 403)
    const body = request.postDataJSON() as { report?: unknown; checkin?: unknown }
    // A report's photo, or a flagged check-in's (M10 task 5), never both.
    const checkin = typeof body.checkin === 'string' ? body.checkin : null
    const key = String(checkin ?? body.report)
    const path = checkin ? server.checkinPhotos[checkin] : server.photos[key]
    if (!path) return json(route, { error: 'none' }, 404)
    server.opened.push(key)
    const bucket = checkin ? 'checkin-photos' : 'chat-photos'
    return json(route, {
      url: `${FAKE_SUPABASE_URL}/storage/v1/object/sign/${bucket}/${path}?token=t`,
      expires_in: 60,
    })
  })

  // The chat-photos bucket behind those links. Moderators have no other way in.
  await page.route(/\/storage\/v1\/object\/sign\/(chat|checkin)-photos\/(.+)$/, (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = decodeURIComponent(
      /(?:chat|checkin)-photos\/(.+)$/.exec(new URL(request.url()).pathname)?.[1] ?? '',
    )
    server.downloads.push(path)
    const file = server.files.get(path)
    if (!file) return json(route, { statusCode: '404', message: 'Object not found' }, 400)
    return route.fulfill({
      status: 200,
      headers: CORS,
      contentType: file.contentType,
      body: file.bytes,
    })
  })
  return server
}
