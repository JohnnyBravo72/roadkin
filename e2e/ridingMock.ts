import type { Page } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'

/**
 * Riding mode (M6 task 4) answered inside the test like Supabase's functions: start_riding,
 * end_riding and my_riding. When it starts and ends, and what waits meanwhile, is the database's
 * rule: supabase/tests/riding_mode.test.sql. Register after mockSupabaseAuth.
 */
export interface RidingRow {
  started_at: string
  ends_at: string
  ride_out_id: string | null
  destination_name: string | null
}

export interface RidingServer {
  riding: RidingRow | null
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

/** Riding since an hour ago, for five more hours, unless told otherwise. */
export function ridingRow(extra: Partial<RidingRow> = {}): RidingRow {
  return {
    started_at: new Date(Date.now() - 3_600_000).toISOString(),
    ends_at: new Date(Date.now() + 5 * 3_600_000).toISOString(),
    ride_out_id: null,
    destination_name: null,
    ...extra,
  }
}

export async function mockRidingServer(
  page: Page,
  riding: RidingRow | null = null,
): Promise<RidingServer> {
  const server: RidingServer = { riding }
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/*_riding`, async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const fn = new URL(request.url()).pathname.replace('/rest/v1/rpc/', '')
    if (fn === 'start_riding') {
      server.riding ??= ridingRow({ started_at: new Date().toISOString() })
      return route.fulfill({ status: 204, headers: CORS })
    }
    if (fn === 'end_riding') {
      server.riding = null
      return route.fulfill({ status: 204, headers: CORS })
    }
    return route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(server.riding ? [server.riding] : []),
    })
  })
  return server
}
