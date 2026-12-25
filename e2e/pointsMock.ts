import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'

/**
 * Points (M10 task 3) answered inside the test like the database's my_points and
 * my_points_history. What earns points, once and within 1 000 a day, is the database's rule
 * (supabase/tests/points.test.sql). Register after mockSupabaseAuth.
 */
export interface PointsRow {
  id: number
  amount: number
  kind: string
  note: string | null
  created_at: string
  quest_title: Record<string, string> | null
  /** A badge's name (M11 task 1). */
  badge_name?: Record<string, string> | null
}

export interface PointsServer {
  balance: number
  earned: number
  season: number
  history: PointsRow[]
  calls: { fn: string; body: Record<string, unknown> }[]
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

export async function mockPointsServer(
  page: Page,
  init: Partial<Omit<PointsServer, 'calls'>> = {},
): Promise<PointsServer> {
  const server: PointsServer = {
    balance: init.balance ?? 0,
    earned: init.earned ?? init.balance ?? 0,
    season: init.season ?? init.balance ?? 0,
    history: structuredClone(init.history ?? []),
    calls: [],
  }
  const json = (route: Route, body: unknown) =>
    route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })
  await page.route(/\/rest\/v1\/rpc\/(my_points|my_points_history)$/, (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const fn = new URL(request.url()).pathname.replace('/rest/v1/rpc/', '')
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>
    server.calls.push({ fn, body })
    if (fn === 'my_points') {
      return json(route, [
        { balance: server.balance, earned: server.earned, season: server.season },
      ])
    }
    const before = typeof body.before === 'number' ? body.before : Infinity
    const page = Number(body.page ?? 30)
    return json(route, server.history.filter((row) => row.id < before).slice(0, page))
  })
  return server
}
