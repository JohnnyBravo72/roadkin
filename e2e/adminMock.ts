import type { Page, Route } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { categoryRows, type CategoryRow } from './categoriesFixture'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import { RIDER, SESSION_STORAGE_KEY } from './supabaseMock'

/**
 * Staff sign-in (M7 tasks 1 and 2) answered inside the test like Supabase: my_staff_role, the
 * authenticator app's factor (set up, challenge, verify), the audit log and the switch that opens
 * groups and chat to everyone (D79), which answer only an admin's session with the second factor. The rules are the database's: supabase/tests/staff.test.sql.
 * Register after mockSupabaseAuth.
 */
export const RIGHT_CODE = '246810'
export const SECRET = 'JBSWY3DPEHPK3PXP'

export interface AdminServer {
  /** The authenticator app is set up. */
  verified: boolean
  /** Unfinished set-ups that were cleared away. */
  cleared: number
  log: Record<string, unknown>[]
  /** Groups and chat open to everyone (D79); it starts on. */
  groupsOpen: boolean
  recordOpen: boolean
  /** Pins and photos in direct messages and in groups (M9b, D83). */
  extras: { direct: boolean; groups: boolean }
  /** Phones that get the staff member's notifications (my_push_phones). */
  phones: number
  /** Partners (M9 task 1), as the table has them; only an admin with the code reads or writes. */
  partners: Record<string, unknown>[]
  /** Files in the public bucket partner-media, by path. */
  media: Map<string, { contentType: string; bytes: Buffer }>
  /** Partners' places as the table has them, with lat and lng worked out as the database does. */
  places: Record<string, unknown>[]
  /** Quest themes and quests (M9 tasks 2 and 3), as the tables have them. */
  themes: Record<string, unknown>[]
  quests: Record<string, unknown>[]
  checkpoints: Record<string, unknown>[]
  /** Badges (M11 task 1), as the table has them; a published one keeps what earns it. */
  badges: Record<string, unknown>[]
  /** Official challenges (M11 task 3); a published one keeps its goal, days, points and badge. */
  official: Record<string, unknown>[]
  /** Pitstop's categories (D86). */
  categories: CategoryRow[]
  /** Library routes (M12 task 3), with what the database works out from the line. */
  routes: Record<string, unknown>[]
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}
const FACTOR_ID = '0f8e2c4a-6b1d-4e3f-9a7c-5d2b8e1f4a6c'
const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
const now = () => new Date().toISOString()

/** A line sent as `SRID=4326;LINESTRING(lng lat, …)`, as its points. */
const lineOf = (text: string): [number, number][] =>
  /LINESTRING\((.+)\)/
    .exec(text)![1]
    .split(',')
    .map((pair) => pair.trim().split(' ').map(Number) as [number, number])

/** Its length in km, to one decimal, near enough to the database's. */
function kmOf(line: [number, number][]): number {
  let km = 0
  for (let i = 1; i < line.length; i++) {
    const [lng1, lat1] = line[i - 1]
    const [lng2, lat2] = line[i]
    const x = (lng2 - lng1) * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180))
    km += Math.sqrt(x * x + (lat2 - lat1) ** 2) * 111.195
  }
  return Math.round(km * 10) / 10
}

/**
 * What the database works out from a route's line (routes_line): its points, length and start
 * town; here only Rīga is known, as the tests start there.
 */
const withLine = (line: [number, number][] | null) => ({
  route_line: line,
  route_km: line ? kmOf(line) : null,
  start_town:
    line && Math.abs(line[0][0] - 24.106) < 0.1 && Math.abs(line[0][1] - 56.946) < 0.1
      ? 'Rīga'
      : null,
  start_near: line ? false : null,
})

const newRoute = (): Record<string, unknown> => ({
  id: randomUUID(),
  title: {},
  summary: {},
  kinds: [],
  surface: 'paved',
  learner_friendly: false,
  quest_id: null,
  status: 'draft',
  route_km: null,
  route_line: null,
  start_town: null,
  start_near: null,
  cover_path: null,
  updated_at: now(),
})

/**
 * The session's level as the database sees it (private.has_second_factor()): 'aal2' only with the
 * code typed within the last 12 hours (D80).
 */
export function codeLevel(authorization: string | undefined): 'aal1' | 'aal2' {
  const claims = authorization?.split('.')[1]
  if (!claims) return 'aal1'
  const token = JSON.parse(Buffer.from(claims, 'base64url').toString()) as {
    aal?: string
    amr?: { method: string; timestamp: number }[]
  }
  const typedAt = Math.max(
    0,
    ...(token.amr ?? []).filter((m) => m.method === 'totp').map((m) => m.timestamp),
  )
  return token.aal === 'aal2' && typedAt > Date.now() / 1000 - 12 * 3600 ? 'aal2' : 'aal1'
}

/** A session token with the code, typed at `codeAt` (seconds), as Supabase issues it (D80). */
function codeToken(codeAt: number, exp: number): string {
  return [
    base64url({ alg: 'HS256', typ: 'JWT' }),
    base64url({
      sub: RIDER.id,
      role: 'authenticated',
      aud: 'authenticated',
      aal: 'aal2',
      amr: [
        { method: 'password', timestamp: codeAt },
        { method: 'totp', timestamp: codeAt },
      ],
      exp,
    }),
    'e2e-signature-madeup',
  ].join('.')
}

/**
 * `codeHoursAgo`: the app starts in a session that typed the code that many hours ago (it counts for
 * 12, D80). Register after startSignedIn.
 */
export async function mockAdminServer(
  page: Page,
  role: 'admin' | 'moderator',
  {
    verified = false,
    unfinished = false,
    codeHoursAgo,
  }: { verified?: boolean; unfinished?: boolean; codeHoursAgo?: number } = {},
): Promise<AdminServer> {
  if (codeHoursAgo !== undefined) {
    const exp = Math.floor(Date.now() / 1000) + 3600
    const token = codeToken(Math.floor(Date.now() / 1000 - codeHoursAgo * 3600), exp)
    await page.addInitScript(
      ([key, accessToken, expiresAt]) => {
        // Once: later loads keep what the app saved.
        if (sessionStorage.getItem('e2e-code-session')) return
        sessionStorage.setItem('e2e-code-session', '1')
        const stored = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, unknown>
        localStorage.setItem(
          key,
          JSON.stringify({ ...stored, access_token: accessToken, expires_at: expiresAt }),
        )
      },
      [SESSION_STORAGE_KEY, token, exp] as const,
    )
  }
  const server: AdminServer = {
    verified,
    cleared: 0,
    log: [],
    groupsOpen: true,
    recordOpen: false,
    extras: { direct: true, groups: false },
    phones: 1,
    partners: [],
    media: new Map(),
    places: [],
    themes: [],
    quests: [],
    checkpoints: [],
    badges: [],
    official: [],
    routes: [],
    categories: categoryRows(),
  }
  let pending = unfinished
  const factor = (status: string) => ({
    id: FACTOR_ID,
    factor_type: 'totp',
    friendly_name: 'RoadKin',
    status,
    created_at: '2026-12-17T10:00:00Z',
    updated_at: '2026-12-17T10:00:00Z',
  })
  const user = () => ({
    id: RIDER.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: RIDER.email,
    email_confirmed_at: '2026-12-01T10:00:00Z',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: { language: 'en' },
    identities: [],
    factors: server.verified ? [factor('verified')] : pending ? [factor('unverified')] : [],
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  })
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({
      status,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })

  await page.route(
    /\/(auth\/v1\/(user|factors.*)|rest\/v1\/(rpc\/(my_staff_role|my_push_phones|copy_quest|move_quest_checkpoint|save_quest_spots|move_partner_category|route_from_quest|(set_)?(groups|record)_for_everyone|chat_extras_switches|set_chat_extras)|admin_audit_log.*|partners.*|partner_locations.*|partner_categories.*|quest_themes.*|quests.*|quest_checkpoints.*|badges.*|official_challenges.*|routes.*))$/,
    (route) => {
      const request = route.request()
      if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      const path = new URL(request.url()).pathname
      const level = codeLevel(request.headers().authorization)

      if (path.endsWith('/rpc/my_staff_role')) return json(route, role)
      if (path.endsWith('/rpc/my_push_phones')) return json(route, server.phones)
      // Copy as a new version, and moving a checkpoint (quest_versions.sql).
      if (path.endsWith('/rpc/copy_quest') || path.endsWith('/rpc/move_quest_checkpoint')) {
        if (level !== 'aal2' || role !== 'admin') {
          return json(route, { code: '42501', message: 'admin.forbidden' }, 403)
        }
        const body = request.postDataJSON() as { quest?: string; checkpoint?: string; up?: boolean }
        if (path.endsWith('/rpc/copy_quest')) {
          const old = server.quests.find((q) => q.id === body.quest)!
          const copy = {
            ...old,
            id: randomUUID(),
            status: 'draft',
            cover_path: null,
            replaces: old.id,
          }
          server.quests.push(copy)
          for (const c of server.checkpoints.filter((c) => c.quest_id === old.id)) {
            server.checkpoints.push({ ...c, id: randomUUID(), quest_id: copy.id })
          }
          return json(route, copy.id)
        }
        const mine = server.checkpoints.find((c) => c.id === body.checkpoint)!
        const others = server.checkpoints
          .filter((c) => c.quest_id === mine.quest_id)
          .sort((a, b) => Number(a.position) - Number(b.position))
        const at = others.indexOf(mine)
        const other = others[body.up ? at - 1 : at + 1]
        if (!other) return json(route, false)
        ;[mine.position, other.position] = [other.position, mine.position]
        return json(route, true)
      }
      // Pitstop's categories: an admin with the code writes; one with partners isn't deleted.
      if (path.endsWith('/partner_categories') || path.endsWith('/rpc/move_partner_category')) {
        const admin = level === 'aal2' && role === 'admin'
        const method = request.method()
        const sorted = () => server.categories.sort((a, b) => a.position - b.position)
        if (path.endsWith('/partner_categories') && method === 'GET') {
          return json(
            route,
            sorted().filter((c) => admin || !c.hidden),
          )
        }
        if (!admin) return json(route, { code: '42501', message: 'admin.forbidden' }, 403)
        if (path.endsWith('/rpc/move_partner_category')) {
          const { category, up } = request.postDataJSON() as { category: string; up: boolean }
          const at = sorted().findIndex((c) => c.slug === category)
          const [mine, other] = [server.categories[at], server.categories[up ? at - 1 : at + 1]]
          if (!other) return json(route, false)
          ;[mine.position, other.position] = [other.position, mine.position]
          return json(route, true)
        }
        const slug = new URL(request.url()).searchParams.get('slug')?.replace(/^eq\./, '')
        if (method === 'POST') {
          server.categories.push({ cover_path: null, osm_kind: null, ...request.postDataJSON() })
          return route.fulfill({ status: 201, headers: CORS })
        }
        if (method === 'PATCH') {
          Object.assign(
            server.categories.find((c) => c.slug === slug)!,
            request.postDataJSON(),
          )
          return route.fulfill({ status: 204, headers: CORS })
        }
        if (server.partners.some((p) => p.category === slug)) {
          return json(route, { code: '23503', message: 'violates foreign key constraint' }, 409)
        }
        server.categories = server.categories.filter((c) => c.slug !== slug)
        return route.fulfill({ status: 204, headers: CORS })
      }
      // All of a draft's marks at once (quest_spots.sql).
      if (path.endsWith('/rpc/save_quest_spots')) {
        if (level !== 'aal2' || role !== 'admin') {
          return json(route, { code: '42501', message: 'admin.forbidden' }, 403)
        }
        const { quest, spots } = request.postDataJSON() as {
          quest: string
          spots: { id?: string; lat: number; lng: number }[]
        }
        const old = server.checkpoints.filter((c) => c.quest_id === quest)
        server.checkpoints = [
          ...server.checkpoints.filter((c) => c.quest_id !== quest),
          ...spots.map(({ id, lat, lng }, i) => ({
            ...(old.find((c) => c.id === id) ?? {
              id: randomUUID(),
              quest_id: quest,
              name: {},
              hint: null,
              photo_rule: {},
              radius_m: 50,
            }),
            position: i + 1,
            location: `SRID=4326;POINT(${lng} ${lat})`,
          })),
        ]
        return json(route, spots.length)
      }
      // A draft route from a quest, or the quest's own (routes.sql).
      if (path.endsWith('/rpc/route_from_quest')) {
        if (level !== 'aal2' || role !== 'admin') {
          return json(route, { code: '42501', message: 'admin.forbidden' }, 403)
        }
        const { quest } = request.postDataJSON() as { quest: string }
        const own = server.routes.find((r) => r.quest_id === quest)
        if (own) return json(route, own.id)
        const q = server.quests.find((row) => row.id === quest)!
        const slug = server.themes.find((theme) => theme.id === q.theme_id)?.slug
        const made: Record<string, unknown> = {
          ...newRoute(),
          title: q.title,
          summary: q.summary,
          kinds: ['coast', 'twisties', 'forest', 'castles', 'abroad'].includes(String(slug))
            ? [slug]
            : [],
          learner_friendly: q.beginner_friendly,
          quest_id: q.id,
          ...withLine(q.route_line as [number, number][] | null),
        }
        server.routes.push(made)
        return json(route, made.id)
      }
      // Library routes: an admin with the code reads and writes; publishing needs both titles and
      // a line; only a draft is deleted; one route a quest (routes_guard and the checks).
      if (path.endsWith('/routes')) {
        const admin = level === 'aal2' && role === 'admin'
        const method = request.method()
        const params = new URL(request.url()).searchParams
        const eq = (key: string) => params.get(key)?.replace(/^eq\./, '')
        if (method === 'GET') {
          const rows = admin
            ? server.routes.filter(
                (r) =>
                  (!eq('id') || r.id === eq('id')) &&
                  (!eq('quest_id') || r.quest_id === eq('quest_id')),
              )
            : []
          return json(route, rows)
        }
        if (!admin) {
          return json(
            route,
            { code: '42501', message: 'new row violates row-level security policy' },
            403,
          )
        }
        const body = request.postDataJSON() as Record<string, unknown> | null
        const id = eq('id')
        const taken = (questId: unknown, self?: string) =>
          questId && server.routes.some((r) => r.quest_id === questId && r.id !== self)
        if (method === 'POST') {
          if (taken(body?.quest_id)) {
            return json(route, { code: '23505', message: 'duplicate key value' }, 409)
          }
          const row = { ...newRoute(), ...body }
          server.routes.push(row)
          return json(route, { id: row.id }, 201)
        }
        const index = server.routes.findIndex((r) => r.id === id)
        const row = server.routes[index]
        if (method === 'PATCH' && body) {
          if (taken(body.quest_id, id)) {
            return json(route, { code: '23505', message: 'duplicate key value' }, 409)
          }
          const next: Record<string, unknown> = { ...row, ...body, updated_at: now() }
          if (typeof body.line === 'string') {
            Object.assign(next, withLine(lineOf(body.line)))
            delete next.line
          }
          const title = next.title as { en?: string; lv?: string }
          if (next.status === 'published' && (!title.en || !title.lv || !next.route_line)) {
            return json(route, { code: '23514', message: 'new row violates check constraint' }, 400)
          }
          if (next.status === 'draft' && row.status !== 'draft') {
            return json(route, { code: '22023', message: 'route.status' }, 400)
          }
          server.routes[index] = next
          return json(route, { id })
        }
        if (method === 'DELETE') {
          if (row.status !== 'draft') {
            return json(route, { code: '22023', message: 'route.published' }, 400)
          }
          server.routes.splice(index, 1)
          return route.fulfill({ status: 204, headers: CORS })
        }
      }
      if (path.endsWith('/quest_checkpoints')) {
        const admin = level === 'aal2' && role === 'admin'
        const method = request.method()
        const params = new URL(request.url()).searchParams
        const eq = (key: string) => params.get(key)?.replace(/^eq\./, '')
        const withPoint = (row: Record<string, unknown>) => {
          const [lng, lat] = /POINT\(([-0-9.]+) ([-0-9.]+)\)/
            .exec(String(row.location))!
            .slice(1)
            .map(Number)
          return { ...row, lat, lng }
        }
        if (method === 'GET') {
          const rows = admin
            ? server.checkpoints.filter(
                (c) =>
                  (!eq('quest_id') || c.quest_id === eq('quest_id')) &&
                  (!eq('id') || c.id === eq('id')),
              )
            : []
          // In their order, as the database gives them (order=position).
          rows.sort((a, b) => Number(a.position) - Number(b.position))
          return json(route, rows.map(withPoint))
        }
        if (!admin) {
          return json(
            route,
            { code: '42501', message: 'new row violates row-level security policy' },
            403,
          )
        }
        if (method === 'POST') {
          server.checkpoints.push({ id: randomUUID(), ...request.postDataJSON() })
          return route.fulfill({ status: 201, headers: CORS })
        }
        const index = server.checkpoints.findIndex((c) => c.id === eq('id'))
        if (method === 'PATCH') {
          server.checkpoints[index] = { ...server.checkpoints[index], ...request.postDataJSON() }
          return route.fulfill({ status: 204, headers: CORS })
        }
        if (method === 'DELETE') {
          server.checkpoints.splice(index, 1)
          return route.fulfill({ status: 204, headers: CORS })
        }
      }
      // Badges: an admin with the code reads and writes; once published, what earns a badge and
      // what it pays stay, and only a draft is deleted (badges_guard).
      if (path.endsWith('/badges') || path.endsWith('/official_challenges')) {
        const table = path.endsWith('/badges') ? server.badges : server.official
        const admin = level === 'aal2' && role === 'admin'
        const method = request.method()
        const id = new URL(request.url()).searchParams.get('id')?.replace(/^eq\./, '')
        if (method === 'GET') {
          return json(route, admin ? table.filter((row) => !id || row.id === id) : [])
        }
        if (!admin) {
          return json(
            route,
            { code: '42501', message: 'new row violates row-level security policy' },
            403,
          )
        }
        const locked = {
          code: '22023',
          message: table === server.badges ? 'badge.locked' : 'challenge.locked',
        }
        if (method === 'POST') {
          const body = request.postDataJSON() as Record<string, unknown>
          if (table.some((row) => row.slug === body.slug)) {
            return json(route, { code: '23505', message: 'duplicate key value' }, 409)
          }
          table.push({ id: randomUUID(), ...body })
          return route.fulfill({ status: 201, headers: CORS })
        }
        const index = table.findIndex((row) => row.id === id)
        const row = table[index]
        if (method === 'PATCH') {
          const body = request.postDataJSON() as Record<string, unknown>
          // What the database keeps once published: a badge's rule, an official challenge's goal.
          const kept = [
            'slug',
            'rule',
            'threshold',
            'quest_id',
            'goal',
            'goal_value',
            'badge_id',
            'theme_id',
            'points',
            'starts_on',
            'ends_on',
          ]
          if (
            row.status !== 'draft' &&
            (kept.some((key) => key in body && body[key] !== row[key]) || body.status === 'draft')
          ) {
            return json(route, locked, 400)
          }
          table[index] = { ...row, ...body }
          return route.fulfill({ status: 204, headers: CORS })
        }
        if (method === 'DELETE') {
          if (row.status !== 'draft') return json(route, locked, 400)
          table.splice(index, 1)
          return route.fulfill({ status: 204, headers: CORS })
        }
      }
      // Themes and quests: an admin with the code reads and writes, as the tables' rules say.
      const questTable = path.endsWith('/quest_themes')
        ? server.themes
        : path.endsWith('/quests')
          ? server.quests
          : null
      if (questTable) {
        const admin = level === 'aal2' && role === 'admin'
        const method = request.method()
        const id = new URL(request.url()).searchParams.get('id')?.replace(/^eq\./, '')
        if (method === 'GET') {
          return json(route, admin ? questTable.filter((row) => !id || row.id === id) : [])
        }
        if (!admin) {
          return json(
            route,
            { code: '42501', message: 'new row violates row-level security policy' },
            403,
          )
        }
        if (method === 'POST') {
          const body = request.postDataJSON() as Record<string, unknown>
          if (questTable === server.themes && server.themes.some((row) => row.slug === body.slug)) {
            return json(route, { code: '23505', message: 'duplicate key value' }, 409)
          }
          const row = {
            id: randomUUID(),
            status: 'draft',
            route_km: null,
            updated_at: new Date().toISOString(),
            ...body,
          }
          questTable.push(row)
          return json(route, { id: row.id }, 201)
        }
        const index = questTable.findIndex((row) => row.id === id)
        if (method === 'PATCH') {
          const body = request.postDataJSON() as Record<string, unknown>
          // A route comes as text: its points and length, as the database works them out.
          if (typeof body.route === 'string') {
            const line = lineOf(body.route)
            body.route_line = line
            body.route_km = kmOf(line)
          }
          // Publishing needs a checkpoint, as quests_guard says.
          if (
            questTable === server.quests &&
            body.status === 'published' &&
            !server.checkpoints.some((c) => c.quest_id === id)
          ) {
            return json(route, { code: '22023', message: 'quest.no_checkpoints' }, 400)
          }
          questTable[index] = { ...questTable[index], ...body }
          return json(route, { id })
        }
        if (method === 'DELETE') {
          questTable.splice(index, 1)
          return route.fulfill({ status: 204, headers: CORS })
        }
      }
      if (path.endsWith('/partner_locations')) {
        const admin = level === 'aal2' && role === 'admin'
        const method = request.method()
        const params = new URL(request.url()).searchParams
        const eq = (key: string) => params.get(key)?.replace(/^eq\./, '')
        const withPoint = (row: Record<string, unknown>) => {
          const [lng, lat] = /POINT\(([-0-9.]+) ([-0-9.]+)\)/
            .exec(String(row.location))!
            .slice(1)
            .map(Number)
          return { ...row, lat, lng }
        }
        if (method === 'GET') {
          const rows = admin
            ? server.places.filter(
                (p) =>
                  (!eq('partner_id') || p.partner_id === eq('partner_id')) &&
                  (!eq('id') || p.id === eq('id')),
              )
            : []
          return json(route, rows.map(withPoint))
        }
        if (!admin) {
          return json(
            route,
            { code: '42501', message: 'new row violates row-level security policy' },
            403,
          )
        }
        if (method === 'POST') {
          server.places.push({
            id: randomUUID(),
            created_at: new Date().toISOString(),
            ...request.postDataJSON(),
          })
          return route.fulfill({ status: 201, headers: CORS })
        }
        const index = server.places.findIndex((p) => p.id === eq('id'))
        if (method === 'PATCH') {
          server.places[index] = { ...server.places[index], ...request.postDataJSON() }
          return route.fulfill({ status: 204, headers: CORS })
        }
        if (method === 'DELETE') {
          server.places.splice(index, 1)
          return route.fulfill({ status: 204, headers: CORS })
        }
      }
      if (path.endsWith('/partners')) {
        const admin = level === 'aal2' && role === 'admin'
        const method = request.method()
        const id = new URL(request.url()).searchParams.get('id')?.replace(/^eq\./, '')
        if (method === 'GET') {
          const rows = admin ? server.partners.filter((p) => !id || p.id === id) : []
          return json(route, rows)
        }
        if (!admin) {
          return json(
            route,
            { code: '42501', message: 'new row violates row-level security policy' },
            403,
          )
        }
        if (method === 'POST') {
          const row = {
            id: randomUUID(),
            updated_at: new Date().toISOString(),
            ...request.postDataJSON(),
          }
          server.partners.push(row)
          return json(route, { id: row.id }, 201)
        }
        const index = server.partners.findIndex((p) => p.id === id)
        if (method === 'PATCH') {
          server.partners[index] = { ...server.partners[index], ...request.postDataJSON() }
          return json(route, { id })
        }
        if (method === 'DELETE') {
          server.partners.splice(index, 1)
          return route.fulfill({ status: 204, headers: CORS })
        }
      }
      if (path.endsWith('/chat_extras_switches') || path.endsWith('/set_chat_extras')) {
        if (level !== 'aal2' || role !== 'admin') {
          return json(route, { code: '42501', message: 'admin.forbidden' }, 403)
        }
        if (path.endsWith('/chat_extras_switches')) return json(route, [server.extras])
        const { place, is_on } = request.postDataJSON() as {
          place: 'direct' | 'groups'
          is_on: boolean
        }
        server.extras[place] = is_on
        return json(route, is_on)
      }
      if (path.endsWith('_for_everyone')) {
        if (level !== 'aal2' || role !== 'admin') {
          return json(route, { code: '42501', message: 'admin.forbidden' }, 403)
        }
        const which = path.endsWith('record_for_everyone') ? 'recordOpen' : 'groupsOpen'
        if (path.includes('/set_')) {
          server[which] = (request.postDataJSON() as { is_on: boolean }).is_on
        }
        return json(route, server[which])
      }
      if (path.endsWith('/admin_audit_log')) {
        return json(route, level === 'aal2' && role === 'admin' ? server.log : [])
      }
      if (path.endsWith('/user')) {
        return request.method() === 'GET' ? json(route, user()) : route.fallback()
      }
      if (path.endsWith('/challenge')) {
        return json(route, {
          id: 'c1',
          type: 'totp',
          expires_at: Math.floor(Date.now() / 1000) + 300,
        })
      }
      if (path.endsWith('/verify')) {
        const { code } = request.postDataJSON() as { code: string }
        if (code !== RIGHT_CODE) {
          return json(
            route,
            { code: 'mfa_verification_failed', error_code: 'mfa_verification_failed', msg: 'no' },
            422,
          )
        }
        server.verified = true
        const exp = Math.floor(Date.now() / 1000) + 3600
        const token = codeToken(Math.floor(Date.now() / 1000), exp)
        return json(route, {
          access_token: token,
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: exp,
          refresh_token: 'e2e-refresh-aal2',
          user: user(),
        })
      }
      if (request.method() === 'DELETE') {
        pending = false
        server.cleared += 1
        return json(route, { id: FACTOR_ID })
      }
      // Set-up: refused while an unfinished one is there, as Supabase does.
      if (pending) {
        return json(route, { code: 'mfa_factor_name_conflict', msg: 'exists' }, 422)
      }
      pending = true
      return json(route, {
        id: FACTOR_ID,
        type: 'totp',
        friendly_name: 'RoadKin',
        totp: {
          qr_code: '<svg></svg>',
          secret: SECRET,
          uri: `otpauth://totp/RoadKin:rider?secret=${SECRET}&issuer=RoadKin`,
        },
      })
    },
  )
  // Logos (M9 task 1, part 2b): only an admin with the code writes; anyone reads a public file.
  await page.route(/\/storage\/v1\/object\/(public\/)?partner-media.*$/, async (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(request.url()).pathname
    const file = /\/partner-media\/(.+)$/.exec(path)?.[1]
    if (request.method() === 'GET' && path.includes('/public/') && file) {
      const found = server.media.get(decodeURIComponent(file))
      return found
        ? route.fulfill({
            status: 200,
            headers: CORS,
            contentType: found.contentType,
            body: found.bytes,
          })
        : route.fulfill({ status: 404, headers: CORS })
    }
    const admin = codeLevel(request.headers().authorization) === 'aal2' && role === 'admin'
    if (!admin)
      return json(
        route,
        {
          statusCode: '403',
          error: 'Unauthorized',
          message: 'new row violates row-level security policy',
        },
        403,
      )
    if (request.method() === 'POST' && file) {
      server.media.set(decodeURIComponent(file), {
        contentType: request.headers()['content-type'] ?? 'application/octet-stream',
        bytes: request.postDataBuffer() ?? Buffer.alloc(0),
      })
      return json(route, { Key: `partner-media/${file}` })
    }
    if (request.method() === 'DELETE') {
      const { prefixes } = request.postDataJSON() as { prefixes: string[] }
      for (const prefix of prefixes) server.media.delete(prefix)
      return json(
        route,
        prefixes.map((name) => ({ name })),
      )
    }
    return route.fallback()
  })
  return server
}
