import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'

/**
 * Road reports (M12 task 6) answered inside the test as the functions do: the active ones without
 * who reported, reporting, and Still there or Gone. The rules are the database's
 * (supabase/tests/road_reports.test.sql). Register after mockSupabaseAuth.
 */
export interface ReportRow {
  id: string
  kind: 'accident' | 'observation'
  subtype: string | null
  lat: number
  lng: number
  created_at: string
  confirmed_at: string
  mine: boolean
  my_vote: boolean | null
}

export interface RoadServer {
  reports: ReportRow[]
  calls: { fn: string; body: Record<string, unknown> }[]
  /** What report_road answers next instead of 'reported'. */
  next: string | null
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

export async function mockRoadReports(page: Page, reports: ReportRow[] = []): Promise<RoadServer> {
  const server: RoadServer = { reports, calls: [], next: null }
  const json = (route: Route, body: unknown) =>
    route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })
  await page.route(
    /\/rest\/v1\/rpc\/(road_reports_now|report_road|vote_road_report|hide_road_report)$/,
    (route) => {
      const request = route.request()
      if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      const fn = request.url().split('/').pop()!
      if (fn === 'road_reports_now') return json(route, server.reports)
      const body = request.postDataJSON() as Record<string, unknown>
      server.calls.push({ fn, body })
      if (fn === 'report_road') {
        const answer = server.next ?? 'reported'
        server.next = null
        if (answer === 'reported') {
          const now = new Date().toISOString()
          server.reports = [
            ...server.reports,
            {
              id: `new-${server.calls.length}`,
              kind: body.kind as ReportRow['kind'],
              subtype: body.subtype as string | null,
              lat: Number(body.lat),
              lng: Number(body.lng),
              created_at: now,
              confirmed_at: now,
              mine: true,
              my_vote: null,
            },
          ]
        }
        return json(route, answer)
      }
      const report = server.reports.find((r) => r.id === body.report)
      if (fn === 'hide_road_report' || (report?.mine && body.still_there === false)) {
        server.reports = server.reports.filter((r) => r !== report)
      } else if (report) {
        server.reports = server.reports.map((r) =>
          r === report ? { ...r, my_vote: Boolean(body.still_there) } : r,
        )
      }
      return json(route, fn === 'hide_road_report' ? true : 'voted')
    },
  )
  return server
}
