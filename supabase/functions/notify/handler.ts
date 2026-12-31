/**
 * notify (RK-206): sends one inbox entry to the rider's phones. docs/ARCHITECTURE.md §6.
 *
 * Called only by the database (supabase/migrations/*_push.sql, *_riding_mode.sql, *_chat_push.sql):
 * POST {"notification": id}, {"summary": id} when riding mode has ended, or {"chat": id} for new
 * chat messages, with the shared secret in x-notify-secret. push_job(), push_summary_job() and
 * push_chat_job() say which phones and what, and apply every rule; nothing in the request can name
 * a rider, a phone or a text.
 *
 * Answers 200 {"sent", "gone", "failed"}: how many phones; 400 body; 401 secret; 405 method; 500.
 * Logs say how many and which status, never who, where or what.
 *
 * No Deno or Supabase imports: unit tests run it with fakes (handler.test.ts).
 */
import { APP_ADDRESS, type AppPush } from './appPush.ts'
import {
  chatMessage,
  pushMessage,
  summaryMessage,
  type ChatRow,
  type PushMessage,
  type PushRow,
  type SummaryRow,
} from './text.ts'
import { encryptMessage, vapidHeader, type PushTarget, type VapidKeys } from './webPush.ts'

interface Failure {
  message?: string
}

/** The parts of a service-role Supabase client the function uses (see admin.ts). */
export interface AdminClient {
  rpc(
    fn: 'push_job',
    args: { notification: string },
  ): PromiseLike<{ data: PushRow[] | null; error: Failure | null }>
  rpc(
    fn: 'push_summary_job',
    args: { session: string },
  ): PromiseLike<{ data: SummaryRow[] | null; error: Failure | null }>
  rpc(
    fn: 'push_chat_job',
    args: { batch: string },
  ): PromiseLike<{ data: ChatRow[] | null; error: Failure | null }>
  rpc(
    fn: 'push_reached',
    args: { notification: string; phones: number },
  ): PromiseLike<{ data: unknown; error: Failure | null }>
  rpc(
    fn: 'push_result',
    args: { endpoint: string; gone: boolean },
  ): PromiseLike<{ data: unknown; error: Failure | null }>
}

export interface HandlerOptions {
  admin: AdminClient
  secret: string
  vapid: VapidKeys
  /** To RoadKin's own app; null while Firebase isn't set up. */
  app?: AppPush | null
  /** Sends one request to a push service. */
  send?: (url: string, init: RequestInit) => Promise<Response>
  log?: (message: string) => void
}

/** How long a push service keeps trying a phone that is off or out of reach. */
const KEEP_TRYING_S = 24 * 3600
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function createHandler({
  admin,
  secret,
  vapid,
  app = null,
  send = fetch,
  log = (message) => console.error(message),
}: HandlerOptions): (request: Request) => Promise<Response> {
  const answer = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    })

  /** What to send to which phone, or null when the database can't say. */
  async function work(job: Job): Promise<[PushTarget, PushMessage | null][] | null> {
    if (job.kind === 'summary') {
      const { data, error } = await admin.rpc('push_summary_job', { session: job.id })
      return error || !data ? null : data.map((row) => [row, summaryMessage(row)])
    }
    if (job.kind === 'chat') {
      const { data, error } = await admin.rpc('push_chat_job', { batch: job.id })
      return error || !data ? null : data.map((row) => [row, chatMessage(row)])
    }
    const { data, error } = await admin.rpc('push_job', { notification: job.id })
    return error || !data ? null : data.map((row) => [row, pushMessage(row)])
  }

  async function deliver(
    row: PushTarget,
    message: PushMessage | null,
  ): Promise<'sent' | 'gone' | 'failed'> {
    if (!message) return 'failed'
    try {
      if (row.endpoint.startsWith(APP_ADDRESS)) return await deliverToApp(row, message)
      const response = await send(row.endpoint, {
        method: 'POST',
        headers: {
          authorization: await vapidHeader(row.endpoint, vapid),
          'content-encoding': 'aes128gcm',
          'content-type': 'application/octet-stream',
          ttl: String(KEEP_TRYING_S),
          urgency: 'high',
        },
        body: await encryptMessage(JSON.stringify(message), row),
        // The address was checked when it was saved. Never follow it anywhere else.
        redirect: 'manual',
      })
      await response.body?.cancel()
      // The browser unsubscribed or was removed: the phone's row goes.
      const gone = response.status === 404 || response.status === 410
      if (!gone && !response.ok) {
        log(`notify: the push service answered ${response.status}`)
        return 'failed'
      }
      await admin.rpc('push_result', { endpoint: row.endpoint, gone })
      return gone ? 'gone' : 'sent'
    } catch {
      log('notify: a phone could not be reached')
      return 'failed'
    }
  }

  async function deliverToApp(
    row: PushTarget,
    message: PushMessage,
  ): Promise<'sent' | 'gone' | 'failed'> {
    if (!app) {
      log("notify: the app's notifications aren't set up")
      return 'failed'
    }
    const answer = await app(
      row.endpoint.slice(APP_ADDRESS.length),
      await encryptMessage(JSON.stringify(message), row),
      KEEP_TRYING_S,
    )
    if (typeof answer === 'number') {
      log(`notify: Firebase answered ${answer}`)
      return 'failed'
    }
    await admin.rpc('push_result', { endpoint: row.endpoint, gone: answer === 'gone' })
    return answer
  }

  return async (request) => {
    if (request.method !== 'POST') return answer(405, { error: 'method' })
    if (!sameText(request.headers.get('x-notify-secret') ?? '', secret)) {
      return answer(401, { error: 'unauthorized' })
    }
    const job = await jobOf(request)
    if (!job) return answer(400, { error: 'body' })

    const messages = await work(job)
    if (!messages) {
      log('notify: the database could not say what to send')
      return answer(500, { error: 'database' })
    }
    const results = await Promise.all(messages.map(([row, message]) => deliver(row, message)))
    const count = (what: string) => results.filter((result) => result === what).length
    // An SOS: the sender sees how many phones it really reached (D77), never which.
    const first = messages[0]?.[0] as Partial<PushRow> | undefined
    if (
      job.kind === 'notification' &&
      (first?.kind === 'sos_urgent' || first?.kind === 'sos_help')
    ) {
      await admin.rpc('push_reached', { notification: job.id, phones: count('sent') })
    }
    return answer(200, { sent: count('sent'), gone: count('gone'), failed: count('failed') })
  }
}

interface Job {
  kind: 'notification' | 'summary' | 'chat'
  id: string
}

async function jobOf(request: Request): Promise<Job | null> {
  try {
    const body = (await request.json()) as Record<string, unknown>
    for (const kind of ['notification', 'summary', 'chat'] as const) {
      const id = body[kind]
      if (typeof id === 'string' && UUID.test(id)) return { kind, id }
    }
  } catch {
    // Not JSON.
  }
  return null
}

/** Compares without stopping at the first difference. An empty secret never matches. */
function sameText(given: string, expected: string): boolean {
  if (!expected || given.length !== expected.length) return false
  let difference = 0
  for (let i = 0; i < expected.length; i += 1) {
    difference |= given.charCodeAt(i) ^ expected.charCodeAt(i)
  }
  return difference === 0
}
