import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'

/**
 * SOS to the friends a rider picked (M6 task 6) answered inside the test like the database's
 * functions. Who gets it, the place only while it is active, and never across a block are the
 * database's rules (supabase/tests/sos.test.sql); this keeps just enough state for the screens.
 * The rows are copied, so one test can't change another's. Every call is recorded. Register after
 * mockSupabaseAuth.
 */
export interface PickRow {
  friend_id: string
  created_at: string
  opted_out_at: string | null
}

export interface SosRiderRow {
  rider_id: string
  display_name: string | null
  avatar_path: string | null
  picked_at: string
  opted_out: boolean
}

export interface MySosRow {
  id: string
  category: string
  urgent: boolean
  status: 'active' | 'ok' | 'expired'
  created_at: string
  ended_at: string | null
  to_contacts: boolean
  friends: number
  phones: number
}

export interface AnswerRow {
  rider_id: string
  display_name: string | null
  answer: 'coming' | 'cant_help'
  eta_min: number | null
  answered_at: string
}

export interface HelpRow {
  id: string
  rider_id: string
  display_name: string | null
  avatar_path: string | null
  bike_model: string | null
  category: string
  urgent: boolean
  status: 'active' | 'ok' | 'expired'
  lat: number | null
  lng: number | null
  accuracy_m: number | null
  plus_code: string | null
  created_at: string
  ended_at: string | null
  my_answer: 'coming' | 'cant_help' | null
  my_eta_min: number | null
}

export interface SosServer {
  picks: PickRow[]
  riders: SosRiderRow[]
  mine: MySosRow | null
  answers: AnswerRow[]
  help: Record<string, HelpRow>
  calls: { fn: string; body: Record<string, unknown> }[]
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
}

const FUNCTIONS = [
  'add_sos_friend',
  'remove_sos_friend',
  'my_sos_riders',
  'opt_out_of_sos',
  'undo_sos_opt_out',
  'request_help',
  'my_sos',
  'sos_answers',
  'help_request',
  'answer_help_request',
  'end_sos',
]

export function pick(friendId: string, optedOut = false): PickRow {
  return {
    friend_id: friendId,
    created_at: '2026-12-20T10:00:00Z',
    opted_out_at: optedOut ? '2026-12-21T10:00:00Z' : null,
  }
}

export async function mockSosServer(
  page: Page,
  init: Partial<Omit<SosServer, 'calls'>> = {},
): Promise<SosServer> {
  const server: SosServer = {
    picks: structuredClone(init.picks ?? []),
    riders: structuredClone(init.riders ?? []),
    mine: init.mine ? structuredClone(init.mine) : null,
    answers: structuredClone(init.answers ?? []),
    help: structuredClone(init.help ?? {}),
    calls: [],
  }
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({
      status,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })

  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/sos_friends*`, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    return json(route, server.picks)
  })

  await page.route(new RegExp(`/rest/v1/rpc/(${FUNCTIONS.join('|')})$`), (route) => {
    const request = route.request()
    if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const fn = new URL(request.url()).pathname.replace('/rest/v1/rpc/', '')
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>
    server.calls.push({ fn, body })

    switch (fn) {
      case 'add_sos_friend': {
        const found = server.picks.find((row) => row.friend_id === body.friend)
        if (found) return json(route, found.opted_out_at ? 'opted_out' : 'already')
        server.picks.push(pick(String(body.friend)))
        return json(route, 'added')
      }
      case 'remove_sos_friend': {
        const before = server.picks.length
        server.picks = server.picks.filter(
          (row) => row.friend_id !== body.friend || row.opted_out_at,
        )
        return json(route, server.picks.length < before)
      }
      case 'my_sos_riders':
        // Whether I picked each of them back (D82), from my own picks, as the database works it out.
        return json(
          route,
          server.riders.map((row) => {
            const mine = server.picks.find((p) => p.friend_id === row.rider_id)
            return { ...row, my_pick: !mine ? 'none' : mine.opted_out_at ? 'said_no' : 'picked' }
          }),
        )
      case 'opt_out_of_sos':
      case 'undo_sos_opt_out': {
        const rider = server.riders.find((row) => row.rider_id === body.rider)
        if (!rider) return json(route, 'not_found')
        rider.opted_out = fn === 'opt_out_of_sos'
        return json(route, 'done')
      }
      case 'request_help': {
        const friends = server.picks.filter((row) => !row.opted_out_at).length
        server.mine = {
          id: 's-new',
          category: String(body.category),
          urgent: body.category === 'accident' || body.someone_hurt === true,
          status: 'active',
          created_at: new Date().toISOString(),
          ended_at: null,
          to_contacts: body.to_contacts === true,
          friends,
          phones: friends,
        }
        return json(route, server.mine.id)
      }
      case 'my_sos':
        return json(route, server.mine ? [server.mine] : [])
      case 'sos_answers':
        return json(route, server.answers)
      case 'help_request': {
        const row = server.help[String(body.sos)]
        return json(route, row ? [row] : [])
      }
      case 'answer_help_request': {
        const row = server.help[String(body.sos)]
        if (!row) return json(route, 'not_found')
        if (row.status !== 'active') return json(route, 'ended')
        row.my_answer = body.answer === 'coming' ? 'coming' : 'cant_help'
        row.my_eta_min = typeof body.eta_min === 'number' ? body.eta_min : null
        return json(route, 'done')
      }
      case 'end_sos': {
        if (!server.mine || server.mine.status !== 'active') return json(route, 'none')
        server.mine = { ...server.mine, status: 'ok', ended_at: new Date().toISOString() }
        return json(route, 'ended')
      }
      default:
        return route.fallback()
    }
  })
  return server
}
