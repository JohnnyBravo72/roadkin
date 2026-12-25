import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'

/**
 * Friend challenges (M11 task 2) answered inside the test like the database: my_challenges,
 * create_challenge, answer_challenge, leave_challenge and report_challenge. Who may be challenged,
 * what members see and the bonus are the database's rules (supabase/tests/friend_challenges.test.sql).
 * Every call is recorded. Register after mockSupabaseAuth.
 */
export interface ChallengeRow {
  id: string
  quest_id: string
  quest_title: Record<string, string>
  checkpoints: number
  starts_at: string
  ends_at: string
  status: 'open' | 'closed'
  bonus_points: number
  my_status: 'invited' | 'accepted' | 'completed'
  mine: boolean
  creator_name: string | null
  members: {
    rider_id: string
    display_name: string
    avatar_path: null
    done: number
    completed: boolean
    me: boolean
  }[]
}

export interface ChallengesServer {
  rows: ChallengeRow[]
  calls: { fn: string; body: Record<string, unknown> }[]
  /** What create_challenge answers next instead of a new id, e.g. 'challenge.daily_limit'. */
  refuse: string | null
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

const DAY = 86_400_000

/** A challenge on the coast quest, a week to go, unless told otherwise. */
export function challengeRow(id: string, extra: Partial<ChallengeRow> = {}): ChallengeRow {
  return {
    id,
    quest_id: 'q-coast',
    quest_title: { en: 'Lighthouses of the gulf', lv: 'Līča bākas' },
    checkpoints: 3,
    starts_at: new Date(Date.now() - DAY).toISOString(),
    ends_at: new Date(Date.now() + 6 * DAY).toISOString(),
    status: 'open',
    bonus_points: 50,
    my_status: 'accepted',
    mine: false,
    creator_name: 'Bruno Kalniņš',
    members: [],
    ...extra,
  }
}

export async function mockChallengesServer(
  page: Page,
  rows: ChallengeRow[] = [],
): Promise<ChallengesServer> {
  const server: ChallengesServer = { rows: structuredClone(rows), calls: [], refuse: null }
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({
      status,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(body),
    })
  await page.route(
    /\/rest\/v1\/rpc\/(my_challenges|create_challenge|answer_challenge|leave_challenge|report_challenge)$/,
    (route) => {
      const request = route.request()
      if (!request.url().startsWith(FAKE_SUPABASE_URL)) return route.fallback()
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      const fn = new URL(request.url()).pathname.replace('/rest/v1/rpc/', '')
      const body = (request.postDataJSON() ?? {}) as Record<string, unknown>
      server.calls.push({ fn, body })
      const row = server.rows.find((r) => r.id === body.challenge)
      switch (fn) {
        case 'my_challenges':
          return json(route, server.rows)
        case 'create_challenge': {
          if (server.refuse) return json(route, { code: '22023', message: server.refuse }, 400)
          const id = `ch-${server.rows.length + 1}`
          server.rows.unshift(
            challengeRow(id, {
              quest_id: String(body.quest),
              mine: true,
              creator_name: 'Anna Ozola',
              ends_at: new Date(Date.now() + Number(body.days) * DAY).toISOString(),
            }),
          )
          return json(route, id)
        }
        case 'answer_challenge': {
          if (!row || row.my_status !== 'invited') return json(route, 'none')
          if (body.accept) {
            row.my_status = 'accepted'
            return json(route, 'accepted')
          }
          server.rows = server.rows.filter((r) => r !== row)
          return json(route, 'declined')
        }
        case 'leave_challenge': {
          if (!row || row.my_status !== 'accepted') return json(route, 'none')
          server.rows = server.rows.filter((r) => r !== row)
          return json(route, 'left')
        }
        default:
          return json(route, row && !row.mine ? 'sent' : 'not_found')
      }
    },
  )
  return server
}
