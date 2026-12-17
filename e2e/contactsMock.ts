import { randomUUID } from 'node:crypto'
import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'

/**
 * Emergency contacts (M6 task 2) answered inside the test like Supabase: the owner's table read,
 * adding, removing, and the three functions behind a contact's link. The rules are the database's:
 * supabase/tests/emergency_contacts.test.sql. Register after mockSupabaseAuth.
 */
export interface ContactRow {
  id: string
  name: string
  phone: string | null
  language: string
  token: string
  notice_opened_at: string | null
  opted_out_at: string | null
}

export interface ContactsServer {
  rows: ContactRow[]
  /** Numbers this rider may not add again. */
  refused: Set<string>
  riderName: string
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

export function contactRow(name: string, extra: Partial<ContactRow> = {}): ContactRow {
  return {
    id: randomUUID(),
    name,
    phone: '+37126000001',
    language: 'lv',
    token: 'ABCDEFGHJKMNPQRT',
    notice_opened_at: null,
    opted_out_at: null,
    ...extra,
  }
}

export async function mockContactsServer(
  page: Page,
  rows: ContactRow[] = [],
): Promise<ContactsServer> {
  const server: ContactsServer = { rows, refused: new Set(), riderName: 'Anna Ozola' }
  const json = (route: Route, body: unknown) =>
    route.fulfill({
      status: 200,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })
  const now = () => new Date().toISOString()

  await page.route(
    /\/rest\/v1\/(emergency_contacts|rpc\/[a-z_]*(contact|opt_out)[a-z_]*)/,
    (route) => {
      const request = route.request()
      if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      const path = new URL(request.url()).pathname.replace('/rest/v1/', '').replace('rpc/', '')
      const body = (request.postDataJSON() ?? {}) as Record<string, string>
      const byId = server.rows.find((row) => row.id === body.contact)
      const byToken = server.rows.find((row) => row.token === body.contact_token)
      switch (path) {
        case 'emergency_contacts':
          return json(route, server.rows)
        case 'add_emergency_contact': {
          if (server.refused.has(body.phone)) {
            return json(route, [{ result: 'opted_out', contact_id: null }])
          }
          const row = contactRow(body.name, { phone: body.phone, language: body.language })
          server.rows.push(row)
          return json(route, [{ result: 'added', contact_id: row.id }])
        }
        case 'remove_emergency_contact':
          server.rows = server.rows.filter((row) => row !== byId)
          return json(route, byId !== undefined)
        case 'contact_notice_opened':
          if (byId) byId.notice_opened_at = now()
          return route.fulfill({ status: 204, headers: CORS })
        case 'contact_notice':
          return json(
            route,
            byToken
              ? [{ rider_name: server.riderName, opted_out: byToken.opted_out_at !== null }]
              : [],
          )
        case 'opt_out_as_contact':
          if (byToken?.phone) {
            server.refused.add(byToken.phone)
            byToken.phone = null
            byToken.opted_out_at = now()
          }
          return json(route, byToken !== undefined)
        case 'take_back_opt_out':
          server.refused.clear()
          return json(route, true)
        default:
          return route.fallback()
      }
    },
  )
  return server
}
