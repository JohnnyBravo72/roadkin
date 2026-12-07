import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import { RIDER } from './supabaseMock'

/**
 * The Friends functions (supabase/migrations/*_kin_links.sql, *_kin_requests.sql,
 * *_kin_live.sql), answered inside the test like PostgREST would, with the same rules in short:
 * a full @handle finds a rider, a part of a name only riders who chose Everyone; a declined
 * request looks open to its sender; a block declines the blocked rider's request; an opened
 * invite becomes the inviter's request; codes work once and failed ones share a limit; a
 * personal link finds its rider until it is reset. The rules themselves are tested in supabase/tests/. Use together with mockSupabaseAuth and
 * mockProfileServer, registered after them (it sees requests first and passes on the rest).
 */

export interface Rider {
  id: string
  handle: string
  display_name: string
  avatar_path: string | null
  bike_model: string | null
  /** "Who can find me" is Everyone: found by a part of their name or @handle too. */
  everyone: boolean
}

export const ANDRIS: Rider = {
  id: '00000000-0000-4000-8000-0000000001a1',
  handle: 'andris.o',
  display_name: 'Andris Ozols',
  bike_model: 'Africa Twin',
  avatar_path: null,
  everyone: false,
}
export const ELINA: Rider = {
  id: '00000000-0000-4000-8000-0000000001b1',
  handle: 'elina.r',
  display_name: 'Elīna',
  bike_model: 'Ténéré 700',
  avatar_path: null,
  everyone: false,
}
export const BRUNO: Rider = {
  id: '00000000-0000-4000-8000-0000000001c1',
  handle: 'bruno.k',
  display_name: 'Bruno Kalniņš',
  bike_model: 'MT-07',
  avatar_path: null,
  everyone: true,
}
export const LAURA: Rider = {
  id: '00000000-0000-4000-8000-0000000001d1',
  handle: 'laura.v',
  display_name: 'Laura Vītola',
  bike_model: 'Monster 821',
  avatar_path: null,
  everyone: false,
}
export const OSKARS: Rider = {
  id: '00000000-0000-4000-8000-0000000001e1',
  handle: 'oskars.p',
  display_name: 'Oskars Pētersons',
  bike_model: null,
  avatar_path: null,
  everyone: false,
}
const RIDERS = [ANDRIS, ELINA, BRUNO, LAURA, OSKARS]

/** An invite Andris made: the code in the links tests open. */
export const ANDRIS_CODE = 'K7QM4XPA'
/** What create_kin_invite answers for the signed-in rider. */
export const NEW_CODE = 'H4RV9NQT'

/**
 * Personal links (RK-159): Laura's, the signed-in rider's, and theirs after a reset. In the
 * database's alphabet (no 0, 1, I, L, O): the app refuses a scanned token that isn't.
 */
export const LAURA_TOKEN = 'VTA24XPAH4RV9NQT'
export const MY_TOKEN = 'MYQR4XPAH4RV9NQT'
export const MY_NEW_TOKEN = 'NEWQR4XPAH4RV9NQ'

export interface KinRow {
  rider_id: string
  display_name: string | null
  avatar_path: string | null
  bike_model: string | null
  kin_since: string
}

/** Elīna as a friend since 1 December. */
export const kinRow = (rider: Rider, since = '2026-12-01T10:00:00+00:00'): KinRow => ({
  rider_id: rider.id,
  display_name: rider.display_name,
  avatar_path: rider.avatar_path,
  bike_model: rider.bike_model,
  kin_since: since,
})

export interface RequestRow {
  sender: string
  recipient: string
  /** 'declined' only ever shows to the sender as still open. */
  status: 'pending' | 'declined'
  sent_at: string
}

export interface KinServer {
  kin: KinRow[]
  requests: RequestRow[]
  blocked: { rider: Rider; blocked_at: string }[]
  /** "Riders you've ridden with". */
  suggestions: Rider[]
  /** Every request to a Friends function: its full address and body. */
  calls: { fn: string; url: string; body: Record<string, unknown> }[]
  /** Failed tries left before 'too_many_tries' (the database allows 10 an hour). */
  triesLeft: number
  /** Searches left this hour (the database allows 60). */
  searchesLeft: number
  /** A rider asks the signed-in rider to be friends (tell the app with realtime.kinChanged). */
  ask: (rider: Rider, sentAt?: string) => void
}

export interface KinSeed {
  kin?: KinRow[]
  requests?: RequestRow[]
  blocked?: { rider: Rider; blocked_at: string }[]
  suggestions?: Rider[]
}

const FUNCTIONS = [
  'create_kin_invite',
  'open_kin_invite',
  'my_kin',
  'remove_kin',
  'my_kin_requests',
  'search_riders',
  'rider_profile',
  'kin_suggestions',
  'send_kin_request',
  'answer_kin_request',
  'withdraw_kin_request',
  'block_rider',
  'unblock_rider',
  'my_blocked_riders',
  'my_rider_link',
  'reset_rider_link',
  'rider_by_link',
]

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

/** A function's refusal (raise exception 'kin.…'), as PostgREST sends it. */
const refuse = (route: Route, message: string) =>
  route.fulfill({
    status: 400,
    headers: CORS,
    contentType: 'application/json',
    body: JSON.stringify({ code: 'P0001', details: null, hint: null, message }),
  })

const normalize = (raw: unknown) =>
  String(raw ?? '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()

const NOW = '2026-12-07T09:00:00+00:00'
const in30Days = (at: string) => new Date(Date.parse(at) + 30 * 86_400_000).toISOString()

export async function mockKinServer(page: Page, seed: KinSeed = {}): Promise<KinServer> {
  const server: KinServer = {
    kin: [...(seed.kin ?? [])],
    requests: [...(seed.requests ?? [])],
    blocked: [...(seed.blocked ?? [])],
    suggestions: [...(seed.suggestions ?? [])],
    calls: [],
    triesLeft: 10,
    searchesLeft: 60,
    ask: (rider, sentAt = NOW) => {
      server.requests.push({
        sender: rider.id,
        recipient: RIDER.id,
        status: 'pending',
        sent_at: sentAt,
      })
    },
  }
  // Open invites: code → inviter.
  const invites = new Map<string, Rider | 'me'>([[ANDRIS_CODE, ANDRIS]])

  // Personal links that work: token → rider.
  const links = new Map<string, Rider | 'me'>([
    [LAURA_TOKEN, LAURA],
    [MY_TOKEN, 'me'],
  ])
  let myToken = MY_TOKEN

  const riderById = (id: unknown) => RIDERS.find((rider) => rider.id === id)
  const isBlocked = (id: string) => server.blocked.some((block) => block.rider.id === id)
  const isKin = (id: string) => server.kin.some((row) => row.rider_id === id)
  const theirRequest = (id: string) =>
    server.requests.find(
      (r) => r.sender === id && r.recipient === RIDER.id && r.status === 'pending',
    )
  const myRequest = (id: string) =>
    server.requests.find((r) => r.sender === RIDER.id && r.recipient === id)
  const dropRequest = (request: RequestRow | undefined) => {
    server.requests = server.requests.filter((r) => r !== request)
  }
  const makeKin = (rider: Rider) => {
    server.requests = server.requests.filter(
      (r) => !(r.sender === rider.id || r.recipient === rider.id),
    )
    if (!isKin(rider.id)) server.kin.unshift(kinRow(rider, NOW))
  }

  function relationship(rider: Rider) {
    if (isBlocked(rider.id)) return 'blocked'
    if (isKin(rider.id)) return 'kin'
    if (theirRequest(rider.id)) return 'asks_you'
    if (myRequest(rider.id)) return 'requested'
    return 'none'
  }

  const card = (rider: Rider) => {
    const relation = relationship(rider)
    return {
      rider_id: rider.id,
      handle: rider.handle,
      display_name: rider.display_name,
      avatar_path: rider.avatar_path,
      bike_model: rider.bike_model,
      relationship: relation,
      can_request: relation === 'none',
    }
  }

  const requestRow = (direction: 'incoming' | 'outgoing', rider: Rider, request: RequestRow) => ({
    direction,
    rider_id: rider.id,
    handle: rider.handle,
    display_name: rider.display_name,
    avatar_path: rider.avatar_path,
    bike_model: rider.bike_model,
    sent_at: request.sent_at,
    expires_at: in30Days(request.sent_at),
  })

  function check(raw: unknown) {
    const code = normalize(raw)
    if (server.triesLeft <= 0) return { result: 'too_many_tries', inviter: null, code }
    const inviter = invites.get(code)
    if (!inviter) {
      server.triesLeft -= 1
      return { result: 'invalid', inviter: null, code }
    }
    if (inviter === 'me') return { result: 'own', inviter: null, code }
    return { result: isKin(inviter.id) ? 'already_kin' : 'ok', inviter, code }
  }

  const codeRow = (result: string, inviter: Rider | null) => [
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
    if (!FUNCTIONS.includes(fn)) return route.fallback()
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>
    server.calls.push({ fn, url: request.url(), body })
    const rider = riderById(body.rider ?? body.sender)

    switch (fn) {
      case 'create_kin_invite':
        invites.set(NEW_CODE, 'me')
        return json(route, [{ code: NEW_CODE, expires_at: '2026-12-11T18:00:00+00:00' }])

      case 'open_kin_invite': {
        const { result, inviter, code } = check(body.code)
        if (result !== 'ok' || !inviter) return json(route, codeRow(result, inviter))
        // Used up: it becomes the inviter's request, or friends at once if the rider had asked.
        invites.delete(code)
        if (myRequest(inviter.id)) {
          makeKin(inviter)
          return json(route, codeRow('kin', inviter))
        }
        if (!theirRequest(inviter.id)) server.ask(inviter)
        return json(route, codeRow('ok', inviter))
      }

      case 'my_kin':
        return json(route, server.kin)

      case 'remove_kin': {
        const before = server.kin.length
        server.kin = server.kin.filter((row) => row.rider_id !== body.rider)
        return json(route, server.kin.length < before)
      }

      case 'my_kin_requests':
        return json(route, [
          ...server.requests.flatMap((r) => {
            const from = riderById(r.sender)
            return r.recipient === RIDER.id && r.status === 'pending' && from
              ? [requestRow('incoming', from, r)]
              : []
          }),
          ...server.requests.flatMap((r) => {
            const to = riderById(r.recipient)
            return r.sender === RIDER.id && to ? [requestRow('outgoing', to, r)] : []
          }),
        ])

      case 'search_riders': {
        const query = String(body.query ?? '')
        if (query.length < 2 || query.length > 60) return refuse(route, 'kin.query')
        if (server.searchesLeft <= 0) return refuse(route, 'kin.too_many_searches')
        server.searchesLeft -= 1
        const found = RIDERS.filter(
          (r) =>
            !isBlocked(r.id) &&
            (r.handle === query ||
              (r.everyone &&
                (r.handle.startsWith(query) ||
                  r.display_name
                    .toLowerCase()
                    .split(' ')
                    .some((word) => word.startsWith(query))))),
        )
        return json(route, found.map(card))
      }

      case 'rider_profile': {
        // Out of reach (not found by their @handle, not Everyone, no request or friendship).
        if (!rider) return json(route, [])
        const reachable =
          relationship(rider) !== 'none' ||
          rider.everyone ||
          body.found_with === rider.handle ||
          links.get(normalize(body.found_with)) === rider
        return json(route, reachable ? [card(rider)] : [])
      }

      case 'my_rider_link':
        return json(route, myToken)

      case 'reset_rider_link':
        links.delete(myToken)
        myToken = MY_NEW_TOKEN
        links.set(myToken, 'me')
        return json(route, myToken)

      case 'rider_by_link': {
        const linked = links.get(normalize(body.link_token))
        if (linked === 'me') {
          return json(route, [
            { ...card(LAURA), rider_id: RIDER.id, relationship: 'self', can_request: false },
          ])
        }
        return json(route, linked && !isBlocked(linked.id) ? [card(linked)] : [])
      }

      case 'kin_suggestions':
        return json(route, server.suggestions.filter((r) => relationship(r) === 'none').map(card))

      case 'send_kin_request': {
        if (!rider) return json(route, [{ result: 'unavailable', ask_again_at: null }])
        const relation = relationship(rider)
        let result = 'requested'
        if (relation === 'kin') result = 'already_kin'
        else if (relation === 'asks_you') {
          makeKin(rider)
          result = 'kin'
        } else if (relation === 'requested') result = 'already_requested'
        else if (relation === 'blocked') result = 'unavailable'
        else
          server.requests.push({
            sender: RIDER.id,
            recipient: rider.id,
            status: 'pending',
            sent_at: NOW,
          })
        return json(route, [{ result, ask_again_at: null }])
      }

      case 'answer_kin_request': {
        const asked = rider ? theirRequest(rider.id) : undefined
        if (!rider || !asked) return json(route, 'not_pending')
        if (body.accept === true) {
          makeKin(rider)
          return json(route, 'kin')
        }
        asked.status = 'declined'
        return json(route, 'declined')
      }

      case 'withdraw_kin_request': {
        const mine = rider ? myRequest(rider.id) : undefined
        dropRequest(mine)
        return json(route, mine !== undefined)
      }

      case 'block_rider': {
        if (!rider || isBlocked(rider.id)) return json(route, false)
        server.blocked.unshift({ rider, blocked_at: NOW })
        server.kin = server.kin.filter((row) => row.rider_id !== rider.id)
        dropRequest(myRequest(rider.id))
        // Their request stays, declined: to them it still looks open.
        const asked = theirRequest(rider.id)
        if (asked) asked.status = 'declined'
        return json(route, true)
      }

      case 'unblock_rider': {
        const before = server.blocked.length
        server.blocked = server.blocked.filter((block) => block.rider.id !== body.rider)
        return json(route, server.blocked.length < before)
      }

      case 'my_blocked_riders':
        return json(
          route,
          server.blocked.map(({ rider: r, blocked_at }) => ({
            rider_id: r.id,
            handle: r.handle,
            display_name: r.display_name,
            avatar_path: r.avatar_path,
            blocked_at,
          })),
        )
    }
  })

  return server
}
