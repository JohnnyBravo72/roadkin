import type { Page } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'

/**
 * Report (M7 task 3) answered inside the test: every report_* call is recorded and answered with
 * `answer` (the database's rules: supabase/tests/reports.test.sql). Register after mockSupabaseAuth.
 */
export interface ReportsServer {
  sent: { fn: string; body: Record<string, unknown> }[]
  answer: 'sent' | 'daily_limit' | 'not_found'
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

export async function mockReportsServer(page: Page): Promise<ReportsServer> {
  const server: ReportsServer = { sent: [], answer: 'sent' }
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/report_*`, (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    server.sent.push({
      fn: new URL(request.url()).pathname.replace('/rest/v1/rpc/', ''),
      body: (request.postDataJSON() ?? {}) as Record<string, unknown>,
    })
    return route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(server.answer),
    })
  })
  return server
}
