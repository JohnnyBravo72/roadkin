import { randomUUID } from 'node:crypto'
import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'

/**
 * The inbox (M6 task 3) answered inside the test like Supabase's functions: my_notifications,
 * my_unread_notifications and mark_notifications_read. What lands in it, and what is left out, is
 * the database's rule: supabase/tests/notifications.test.sql. Register after mockSupabaseAuth.
 */

export interface InboxRow {
  id: string
  kind: string
  created_at: string
  read_at: string | null
  rider_id: string | null
  display_name: string | null
  avatar_path: null
  ride_out_id: string | null
  destination_name: string | null
  /** A group's entry (M7 task 7). */
  group_id?: string | null
  /** A review of check-ins (M10 task 5): the quest, and why they weren't counted. */
  quest_id?: string | null
  note?: string | null
}

export interface InboxServer {
  /** Newest first, as the database gives them. */
  rows: InboxRow[]
  /** The argument of every mark_notifications_read: an entry's id, or null for all. */
  marked: (string | null)[]
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

/** One unread entry from five minutes ago, unless told otherwise. */
export function inboxRow(kind: string, extra: Partial<InboxRow> = {}): InboxRow {
  return {
    id: randomUUID(),
    kind,
    created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
    read_at: null,
    rider_id: null,
    display_name: null,
    avatar_path: null,
    ride_out_id: null,
    destination_name: null,
    ...extra,
  }
}

export async function mockInboxServer(page: Page, rows: InboxRow[]): Promise<InboxServer> {
  const server: InboxServer = { rows, marked: [] }
  const json = (route: Route, body: unknown) =>
    route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })

  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/*notifications*`, async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const unread = () => server.rows.filter((row) => row.read_at === null)
    switch (new URL(request.url()).pathname.replace('/rest/v1/rpc/', '')) {
      case 'my_notifications':
        return json(route, server.rows)
      case 'my_unread_notifications':
        return json(route, unread().length)
      case 'mark_notifications_read': {
        const body = (request.postDataJSON() ?? {}) as { notification?: string }
        server.marked.push(body.notification ?? null)
        const rows = unread().filter((row) => !body.notification || row.id === body.notification)
        for (const row of rows) row.read_at = new Date().toISOString()
        return json(route, rows.length)
      }
      default:
        return route.fallback()
    }
  })
  return server
}
