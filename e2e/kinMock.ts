import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'

/**
 * The Kin functions (supabase/migrations/*_kin_links.sql), answered inside the test like
 * PostgREST would, with the same rules in short: codes work once, a rider's own code says
 * 'own', failed looks and accepts share one limit. Use together with mockSupabaseAuth and
 * mockProfileServer, registered after them (it sees requests first and passes on the rest).
 */

export const ANDRIS = {
  id: '00000000-0000-4000-8000-0000000001a1',
  display_name: 'Andris Ozols',
  bike_model: 'Africa Twin',
  avatar_path: null,
}
/** An invite Andris made: the code in the links tests open. */
export const ANDRIS_CODE = 'K7QM4XPA'
/** What create_kin_invite answers for the signed-in rider. */
export const NEW_CODE = 'H4RV9NQT'

export interface KinRow {
  rider_id: string
  display_name: string | null
  avatar_path: string | null
  bike_model: string | null
  kin_since: string
}

export interface KinServer {
  kin: KinRow[]
  /** Every request to a Kin function: its full address and body. */
  calls: { fn: string; url: string; body: Record<string, unknown> }[]
  /** Failed tries left before 'too_many_tries' (the database allows 10 an hour). */
  triesLeft: number
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

const json = (route: Route, body: unknown) =>
  route.fulfill({
    status: 200,
    headers: CORS,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })

const normalize = (raw: unknown) =>
  String(raw ?? '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()

export async function mockKinServer(page: Page, kin: KinRow[] = []): Promise<KinServer> {
  const server: KinServer = { kin: [...kin], calls: [], triesLeft: 10 }
  // Open invites: code → inviter.
  const invites = new Map<string, typeof ANDRIS | 'me'>([[ANDRIS_CODE, ANDRIS]])

  function check(raw: unknown) {
    const code = normalize(raw)
    if (server.triesLeft <= 0) return { result: 'too_many_tries', inviter: null, code }
    const inviter = invites.get(code)
    if (!inviter) {
      server.triesLeft -= 1
      return { result: 'invalid', inviter: null, code }
    }
    if (inviter === 'me') return { result: 'own', inviter: null, code }
    const already = server.kin.some((row) => row.rider_id === inviter.id)
    return { result: already ? 'already_kin' : 'ok', inviter, code }
  }

  const row = (result: string, inviter: typeof ANDRIS | null) => [
    {
      result,
      rider_id: inviter?.id ?? null,
      display_name: inviter?.display_name ?? null,
      bike_model: inviter?.bike_model ?? null,
    },
  ]

  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/**`, async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const fn = new URL(request.url()).pathname.replace('/rest/v1/rpc/', '')
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>
    if (
      ![
        'create_kin_invite',
        'peek_kin_invite',
        'accept_kin_invite',
        'my_kin',
        'remove_kin',
      ].includes(fn)
    ) {
      return route.fallback()
    }
    server.calls.push({ fn, url: request.url(), body })

    switch (fn) {
      case 'create_kin_invite':
        invites.set(NEW_CODE, 'me')
        return json(route, [{ code: NEW_CODE, expires_at: '2026-12-11T18:00:00+00:00' }])
      case 'peek_kin_invite': {
        const { result, inviter } = check(body.code)
        return json(route, row(result, inviter))
      }
      case 'accept_kin_invite': {
        const { result, inviter, code } = check(body.code)
        if (result === 'ok' && inviter) {
          invites.delete(code)
          server.kin.unshift({
            rider_id: inviter.id,
            display_name: inviter.display_name,
            avatar_path: inviter.avatar_path,
            bike_model: inviter.bike_model,
            kin_since: '2026-12-04T18:00:00+00:00',
          })
        }
        return json(route, row(result, inviter))
      }
      case 'my_kin':
        return json(route, server.kin)
      case 'remove_kin': {
        const before = server.kin.length
        server.kin = server.kin.filter((k) => k.rider_id !== body.rider)
        return json(route, server.kin.length < before)
      }
    }
  })

  return server
}
