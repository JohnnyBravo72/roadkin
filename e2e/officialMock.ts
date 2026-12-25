import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'

/**
 * Official challenges for riders (M11 task 3) answered inside the test like the database:
 * my_official_challenges and join_official_challenge. What counts and when is the database's rule
 * (supabase/tests/official_challenges.test.sql). Register after mockSupabaseAuth.
 */
export interface OfficialRow {
  id: string
  slug: string
  title: Record<string, string>
  summary: Record<string, string>
  goal: string
  goal_value: number
  theme_name: Record<string, string> | null
  host_name: string | null
  badge_name: Record<string, string> | null
  badge_icon: string | null
  badge_tone: string | null
  points: number
  starts_on: string
  ends_on: string
  joined: boolean
  progress: number
  completed_at: string | null
}

export interface OfficialServer {
  rows: OfficialRow[]
  joins: string[]
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

/** A Riga day this many days from today, as yyyy-mm-dd. */
export const rigaDay = (offset: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Riga' }).format(
    new Date(Date.now() + offset * 86_400_000),
  )

/** A challenge on now, not joined, unless told otherwise. */
export function officialRow(slug: string, extra: Partial<OfficialRow> = {}): OfficialRow {
  return {
    id: `official-${slug}`,
    slug,
    title: { en: slug, lv: slug },
    summary: { en: `About ${slug}.`, lv: `Par ${slug}.` },
    goal: 'quests',
    goal_value: 2,
    theme_name: null,
    host_name: null,
    badge_name: null,
    badge_icon: null,
    badge_tone: null,
    points: 100,
    starts_on: rigaDay(-3),
    ends_on: rigaDay(20),
    joined: false,
    progress: 0,
    completed_at: null,
    ...extra,
  }
}

export async function mockOfficialServer(
  page: Page,
  rows: OfficialRow[] = [],
): Promise<OfficialServer> {
  const server: OfficialServer = { rows: structuredClone(rows), joins: [] }
  const json = (route: Route, body: unknown) =>
    route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })
  await page.route(
    /\/rest\/v1\/rpc\/(my_official_challenges|join_official_challenge)$/,
    (route) => {
      const request = route.request()
      if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      if (request.url().endsWith('/my_official_challenges')) return json(route, server.rows)
      const body = (request.postDataJSON() ?? {}) as { challenge?: string }
      const row = server.rows.find((r) => r.id === body.challenge)
      server.joins.push(String(body.challenge))
      if (!row || row.starts_on > rigaDay(0)) return json(route, 'none')
      if (row.joined) return json(route, 'already')
      row.joined = true
      return json(route, 'joined')
    },
  )
  return server
}
