import { categoryRows } from './categoriesFixture'
import type { Page, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import { mockRealtime, type RealtimeMock } from './realtimeMock'

/**
 * Answers the app's Supabase Auth requests inside the test, like the real server would, and
 * records them. Default answers are the happy path; a test changes one with `answer()`.
 */

export const RIDER = { id: '00000000-0000-4000-8000-0000000000a1', email: 'rider@road.lv' }

/** e.g. 'token:password', 'token:pkce', 'signup', 'otp', 'verify', 'recover', 'user', 'logout' */
export type Endpoint = string

export interface RecordedRequest {
  method: string
  endpoint: Endpoint
  query: Record<string, string>
  body: Record<string, unknown> | null
}

export interface Answer {
  status: number
  body?: unknown
  headers?: Record<string, string>
}

/** A fixed answer, or a function deciding per request (undefined: answer as usual). */
export type Override = Answer | ((request: RecordedRequest) => Answer | undefined)

export interface AuthMock {
  requests: RecordedRequest[]
  /** Requests to one endpoint, oldest first. */
  calls: (endpoint: Endpoint) => RecordedRequest[]
  answer: (endpoint: Endpoint, answer: Override) => void
  /** Realtime: a signed-in app listens there for changes to its Friends lists and ride-outs. */
  realtime: RealtimeMock
}

/** A Supabase-style error response. */
export function authError(status: number, code: string, message = code): Answer {
  return { status, body: { error_code: code, code, msg: message, message } }
}

/** Supabase's refusal for an address it emailed less than a minute ago. */
export const emailWait = (seconds: number) =>
  authError(
    429,
    'over_email_send_rate_limit',
    `For security purposes, you can only request this after ${seconds} seconds.`,
  )

/** Supabase's refusal while the project's hourly email limit is used up. */
export const emailLimitReached = () =>
  authError(429, 'over_email_send_rate_limit', 'email rate limit exceeded')

function base64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url')
}

function authUser(confirmed = true) {
  const at = '2026-12-01T10:00:00Z'
  return {
    id: RIDER.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: RIDER.email,
    email_confirmed_at: confirmed ? at : null,
    confirmation_sent_at: at,
    app_metadata: { provider: 'email', providers: ['email'] },
    // The language saved on the account (auth emails use it). A test in another language sees
    // the app save its own choice: PUT /user with { data: { language } }.
    user_metadata: { language: 'en' },
    identities: [],
    created_at: at,
    updated_at: at,
  }
}

let sessionsIssued = 0

function session() {
  const exp = Math.floor(Date.now() / 1000) + 3600
  const claims = {
    // No two tokens are the same, also within one second.
    jti: `e2e-${++sessionsIssued}`,
    sub: RIDER.id,
    email: RIDER.email,
    role: 'authenticated',
    aud: 'authenticated',
    exp,
  }
  return {
    access_token: `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url(claims)}.e2e-signature-madeup`,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    refresh_token: 'e2e-refresh-token',
    user: authUser(),
  }
}

function defaultAnswer(request: RecordedRequest): Answer {
  switch (request.endpoint) {
    case 'token:password':
    case 'token:pkce':
    case 'token:refresh_token':
    case 'verify':
      return { status: 200, body: session() }
    case 'signup':
      // Email confirmation is on: an account, but no session until the code is confirmed.
      return { status: 200, body: authUser(false) }
    case 'otp':
    case 'recover':
    case 'resend':
      return { status: 200, body: {} }
    case 'user':
      return { status: 200, body: authUser() }
    case 'logout':
      return { status: 204 }
    case '/rest/v1/bikes':
      // The Ride button and Home look for the main bike on every signed-in visit: none, unless
      // the test mocks the Garage (garageMock.ts), which sees requests first.
      return { status: 200, body: [] }
    case '/rest/v1/rpc/my_kin_requests':
      // Home counts the rider's Friends requests on every signed-in visit: none, unless the
      // test mocks the Friends server (kinMock.ts), which sees requests first.
      return { status: 200, body: [] }
    case '/rest/v1/rpc/my_ride_states':
      // Where the rider stands on their rides, read at every signed-in start: none, unless the
      // test mocks ride-outs (rideOutMock.ts), which sees requests first.
      return { status: 200, body: [] }
    case '/rest/v1/rpc/my_staff_role':
      // Settings asks whether to show the admin row: a rider, unless the test says otherwise.
      return { status: 200, body: null }
    case '/rest/v1/emergency_contacts':
      // Kept on the phone for an SOS, so read at every signed-in start: none, unless the test
      // mocks them (contactsMock.ts).
      return { status: 200, body: [] }
    case '/rest/v1/rpc/my_riding':
      // Riding mode, read at every signed-in start: off, unless the test mocks it (ridingMock.ts).
      return { status: 200, body: [] }
    case '/rest/v1/notification_prefs':
      // Settings › Notifications: no row yet, everything on; saving answers with nothing.
      return request.method === 'GET' ? { status: 200, body: [] } : { status: 201 }
    case '/rest/v1/rpc/my_suspension':
      // Home asks whether the account is suspended: it isn't, unless the test mocks moderation.
      return { status: 200, body: [] }
    case '/rest/v1/rpc/am_i_last_admin':
      // Delete account asks whether this is the only admin left: no, unless the test says so.
      return { status: 200, body: false }
    case '/rest/v1/rpc/groups_open_to_me':
      // Home asks whether to show Groups: not yet (the tester list), unless the test mocks groups
      // (groupsMock.ts).
      return { status: 200, body: false }
    case '/rest/v1/rpc/record_open_to_me':
      // The Ride tab asks whether this rider may record: not yet (D93), unless the test mocks Record
      // (recordMock.ts).
      return { status: 200, body: false }
    case '/rest/v1/rpc/rider_rides':
      // A friend's screen asks for the rides they show: none, unless the test mocks Record
      // (recordMock.ts).
      return { status: 200, body: [] }
    case '/rest/v1/rpc/group_ride_outs':
      // A group's page lists its rides for members: none, unless the test says.
      return { status: 200, body: [] }
    case '/rest/v1/rpc/groups_a_block_ends':
      // The block sheet asks which groups a block ends a place in: none, unless the test says.
      return { status: 200, body: [] }
    case '/rest/v1/rpc/my_conversations':
      // A group's page and Home's Chat row read the rider's chats: none, unless the test mocks chat
      // (chatMock.ts).
      return { status: 200, body: [] }
    case '/rest/v1/rpc/can_message':
      // A friend's screen asks whether to offer Message (task 13): no, unless the test mocks chat.
      return { status: 200, body: false }
    case '/rest/v1/rpc/my_kin':
      // Home's nudge to pick who gets the SOS reads the rider's friends: none, unless the test
      // mocks the Friends server (kinMock.ts), which sees requests first.
      return { status: 200, body: [] }
    case '/rest/v1/sos_friends':
      // The friends picked for the rider's SOS (M6 task 6): none, unless the test mocks SOS.
      return { status: 200, body: [] }
    case '/rest/v1/rpc/my_sos':
      // The rider's own SOS, read by the SOS sheet: none, unless the test mocks SOS.
      return { status: 200, body: [] }
    case '/rest/v1/rpc/my_unread_notifications':
      // Home's bell, on every signed-in visit: nothing new, unless the test mocks the inbox.
      return { status: 200, body: 0 }
    case '/rest/v1/quest_runs':
      // The Quest tab's quests under way: none, unless the test mocks check-ins (checkinsMock.ts).
      return { status: 200, body: [] }
    case '/rest/v1/rpc/top_quests':
    case '/rest/v1/rpc/top_routes':
    case '/rest/v1/rpc/top_bikers':
      // Pitstop's Top: empty, unless the test mocks it (mockTop in pitstopMock.ts).
      return { status: 200, body: [] }
    case '/rest/v1/partners':
      // Pitstop's Services (M12 task 2): no partners, unless the test mocks them (pitstopMock.ts).
      return { status: 200, body: [] }
    case '/rest/v1/partner_categories':
      // Pitstop's categories (D86), as the migration made them.
      return { status: 200, body: categoryRows() }
    case '/rest/v1/quests':
    case '/rest/v1/saved_routes':
    case '/rest/v1/routes':
      // Home counts the rider's saved routes (M12 task 4); the library is empty, unless the test
      // mocks routes (routesMock.ts), which sees requests first. The Map tab reads the quests'
      // checkpoints (M12 task 5): none, unless the test mocks quests (questsMock.ts).
      return { status: 200, body: [] }
    case '/rest/v1/rpc/road_reports_now':
      // Road reports on the Map tab (M12 task 6): none, unless the test mocks them.
      return { status: 200, body: [] }
    case '/rest/v1/rpc/my_official_challenges':
      // The Ride tab shows the official challenges the rider joined (M11 task 3): none, unless
      // the test mocks them (officialMock.ts), which sees requests first.
      return { status: 200, body: [] }
    case 'authorize': {
      // Google said yes: back to the app with a one-time code.
      const back = new URL(request.query.redirect_to)
      back.searchParams.set('code', 'e2e-oauth-code')
      return { status: 302, headers: { location: back.toString() } }
    }
    default:
      return { status: 404, body: { msg: `not mocked: ${request.endpoint}` } }
  }
}

/** Where supabase-js keeps the session: sb-<first part of the host>-auth-token. */
export const SESSION_STORAGE_KEY = `sb-${new URL(FAKE_SUPABASE_URL).hostname.split('.')[0]}-auth-token`

/**
 * Starts the app signed in as RIDER, as if they had signed in on this device earlier (a valid
 * session in storage: no sign-in form, in any language). Use with mockSupabaseAuth.
 * `userMetadata` replaces the account's metadata, e.g. { language: 'lv' }.
 */
export async function startSignedIn(page: Page, userMetadata?: Record<string, unknown>) {
  const stored = session()
  const value = JSON.stringify(
    userMetadata ? { ...stored, user: { ...stored.user, user_metadata: userMetadata } } : stored,
  )
  await page.addInitScript(
    ([key, json]) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, json)
    },
    [SESSION_STORAGE_KEY, value] as const,
  )
}

/** The sign-in token runs out, as it does an hour after it was issued. Resolves to that token. */
export async function expireSession(page: Page): Promise<string> {
  return page.evaluate((key) => {
    const stored = JSON.parse(localStorage.getItem(key)!) as { access_token: string }
    const expired = { ...stored, expires_at: Math.floor(Date.now() / 1000) - 60, expires_in: 0 }
    localStorage.setItem(key, JSON.stringify(expired))
    return stored.access_token
  }, SESSION_STORAGE_KEY)
}

/** The sign-in token the app holds now. */
export async function currentToken(page: Page): Promise<string> {
  return page.evaluate(
    (key) => (JSON.parse(localStorage.getItem(key)!) as { access_token: string }).access_token,
    SESSION_STORAGE_KEY,
  )
}

export async function mockSupabaseAuth(page: Page): Promise<AuthMock> {
  const requests: RecordedRequest[] = []
  const answers = new Map<Endpoint, Override>()

  await page.route(`${FAKE_SUPABASE_URL}/**`, async (route: Route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.replace(/^\/auth\/v1\//, '')
    const query = Object.fromEntries(url.searchParams)
    const endpoint = path === 'token' ? `token:${query.grant_type}` : path
    let body: Record<string, unknown> | null
    try {
      body = request.postDataJSON() as Record<string, unknown> | null
    } catch {
      body = null // not JSON
    }
    const recorded: RecordedRequest = { method: request.method(), endpoint, query, body }
    requests.push(recorded)

    const override = answers.get(endpoint)
    const answer =
      (typeof override === 'function' ? override(recorded) : override) ?? defaultAnswer(recorded)
    await route.fulfill({
      status: answer.status,
      headers: { 'access-control-allow-origin': '*', ...answer.headers },
      contentType: answer.body === undefined ? undefined : 'application/json',
      body: answer.body === undefined ? undefined : JSON.stringify(answer.body),
    })
  })

  return {
    requests,
    calls: (endpoint) => requests.filter((request) => request.endpoint === endpoint),
    answer: (endpoint, answer) => answers.set(endpoint, answer),
    realtime: await mockRealtime(page),
  }
}
