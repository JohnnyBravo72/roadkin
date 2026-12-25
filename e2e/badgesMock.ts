import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'

/**
 * The rider's badges (M11 task 1) answered inside the test like the database: my_badges and
 * mark_badges_seen. What earns a badge is the database's rule (supabase/tests/badges.test.sql).
 * Register after mockSupabaseAuth.
 */
export interface BadgeRow {
  id: string
  slug: string
  category: string
  name: Record<string, string>
  how: Record<string, string>
  icon: string
  tone: string
  rule: string
  threshold: number
  points: number
  starts_on: string | null
  ends_on: string | null
  progress: number
  earned_at: string | null
  seen_at: string | null
}

export interface BadgesServer {
  rows: BadgeRow[]
  /** How many times mark_badges_seen was called. */
  marked: number
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

/** A published badge, not yet earned, unless told otherwise. */
export function badgeRow(slug: string, extra: Partial<BadgeRow> = {}): BadgeRow {
  return {
    id: `badge-${slug}`,
    slug,
    category: 'quests',
    name: { en: slug, lv: slug },
    how: { en: `Earn ${slug}.`, lv: `Nopelni ${slug}.` },
    icon: 'trophy',
    tone: 'sun',
    rule: 'quests',
    threshold: 1,
    points: 0,
    starts_on: null,
    ends_on: null,
    progress: 0,
    earned_at: null,
    seen_at: null,
    ...extra,
  }
}

export async function mockBadgesServer(page: Page, rows: BadgeRow[] = []): Promise<BadgesServer> {
  const server: BadgesServer = { rows: structuredClone(rows), marked: 0 }
  const json = (route: Route, body: unknown) =>
    route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })
  await page.route(/\/rest\/v1\/rpc\/(my_badges|mark_badges_seen)$/, (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    if (request.url().endsWith('/my_badges')) return json(route, server.rows)
    server.marked += 1
    const now = new Date().toISOString()
    let count = 0
    for (const row of server.rows) {
      if (row.earned_at && !row.seen_at) {
        row.seen_at = now
        count += 1
      }
    }
    return json(route, count)
  })
  return server
}
