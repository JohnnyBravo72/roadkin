import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import { RIDER } from './supabaseMock'

/**
 * The route library's reads and saves (M12 task 4), answered inside the test as the tables' rules
 * do: published routes for everyone (the app's own status filter is recorded, so the test can
 * check it), a draft only for staff, a published quest embedded on its route, and the signed-in
 * rider's own saves. supabase/tests/routes.test.sql checks the same rules in the database.
 */
export interface RouteRow {
  id: string
  title: Record<string, string>
  summary: Record<string, string>
  kinds: string[]
  surface: 'paved' | 'some_gravel' | 'gravel'
  learner_friendly: boolean
  route_km: number | null
  start_town: string | null
  start_near: boolean | null
  cover_path: string | null
  status: 'draft' | 'published' | 'archived'
  route_line: [number, number][] | null
  route_sketch: [number, number][] | null
  quest: { id: string; status: string; title: Record<string, string> } | null
}

export interface RoutesServer {
  /** The rider's saves, as (route id, when) pairs; Save and taking off change it. */
  saved: { route_id: string; saved_at: string }[]
  /** The query strings of the route reads, to check what the app asked for. */
  routeQueries: string[]
  /** Make the next saves and take-offs fail (500), or work again. */
  failSaves: (fail: boolean) => void
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
  'access-control-expose-headers': 'content-range',
}

/** A published route along the coast north of Rīga, about 31 km. */
export function routeRow(extra: Partial<RouteRow> & Pick<RouteRow, 'id'>): RouteRow {
  const line: [number, number][] = [
    [24.105, 56.949],
    [24.2, 57.1],
    [24.3, 57.2],
  ]
  return {
    title: { en: 'Coast north of Riga', lv: 'Piekraste uz ziemeļiem no Rīgas' },
    summary: { en: 'Pine forest and the sea on your left.', lv: 'Priedes un jūra pa kreisi.' },
    kinds: ['coast'],
    surface: 'paved',
    learner_friendly: false,
    route_km: 30.6,
    start_town: 'Rīga',
    start_near: false,
    cover_path: null,
    status: 'published',
    route_line: line,
    route_sketch: line,
    quest: null,
    ...extra,
  }
}

export async function mockRoutes(
  page: Page,
  routes: RouteRow[],
  { saved = [], staff = false }: { saved?: string[]; staff?: boolean } = {},
): Promise<RoutesServer> {
  const server: RoutesServer = {
    saved: saved.map((route_id, i) => ({
      route_id,
      saved_at: new Date(Date.now() - i * 60_000).toISOString(),
    })),
    routeQueries: [],
    failSaves: () => {},
  }
  let failing = false
  server.failSaves = (fail) => {
    failing = fail
  }
  const json = (route: Route, body: unknown, status = 200, headers = {}) =>
    route.fulfill({
      status,
      headers: { ...CORS, ...headers },
      contentType: 'application/json',
      body: JSON.stringify(body),
    })
  const readable = (row: RouteRow) => row.status === 'published' || staff
  // A row as PostgREST gives it: the quest embedded as `quests`, only while a rider may read it.
  const asRow = ({ quest, ...row }: RouteRow) => ({
    ...row,
    quests: quest && (quest.status === 'published' || staff) ? quest : null,
  })

  await page.route(/\/rest\/v1\/routes\?.*$/, async (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const url = new URL(request.url())
    server.routeQueries.push(url.search)
    const id = url.searchParams.get('id')?.replace(/^eq\./, '')
    const status = url.searchParams.get('status')?.replace(/^eq\./, '')
    const rows = routes
      .filter((r) => readable(r) && (!id || r.id === id) && (!status || r.status === status))
      .map(asRow)
    return json(route, rows)
  })

  await page.route(/\/rest\/v1\/saved_routes(\?.*)?$/, async (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const signedIn = (request.headers().authorization ?? '').split('.').length === 3
    const url = new URL(request.url())
    const method = request.method()
    // Saved routes still in the library: the embedded route only while it is published.
    const mine = server.saved
      .map((s) => ({ ...s, route: routes.find((r) => r.id === s.route_id) }))
      .filter((s) => s.route?.status === 'published')
      .sort((a, b) => b.saved_at.localeCompare(a.saved_at))
    if (method === 'HEAD') {
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-range': `*/${signedIn ? mine.length : 0}` },
      })
    }
    if (method === 'GET') {
      if (!signedIn) return json(route, { code: '42501', message: 'permission denied' }, 401)
      if ((url.searchParams.get('select') ?? '').includes('routes!inner')) {
        return json(
          route,
          mine.map((s) => ({ saved_at: s.saved_at, routes: asRow(s.route!) })),
        )
      }
      return json(
        route,
        server.saved.map((s) => ({ route_id: s.route_id })),
      )
    }
    if (failing) return json(route, { message: 'down' }, 500)
    if (method === 'POST') {
      const body = request.postDataJSON() as { route_id: string; rider_id?: string }
      const target = routes.find((r) => r.id === body.route_id)
      // As the rule says: the rider's own save, of a published route, and when is the database's.
      if (
        !target ||
        target.status !== 'published' ||
        (body.rider_id && body.rider_id !== RIDER.id)
      ) {
        return json(route, { code: '42501', message: 'new row violates row-level security' }, 403)
      }
      if (server.saved.some((s) => s.route_id === body.route_id)) {
        return json(route, { code: '23505', message: 'duplicate key value' }, 409)
      }
      server.saved.push({ route_id: body.route_id, saved_at: new Date().toISOString() })
      return route.fulfill({ status: 201, headers: CORS })
    }
    if (method === 'DELETE') {
      const routeId = url.searchParams.get('route_id')?.replace(/^eq\./, '')
      server.saved = server.saved.filter((s) => s.route_id !== routeId)
      return route.fulfill({ status: 204, headers: CORS })
    }
    return route.fallback()
  })
  return server
}
