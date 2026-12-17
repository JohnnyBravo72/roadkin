/**
 * notify (RK-206): sends one inbox entry to the rider's phones. docs/ARCHITECTURE.md §6.
 *
 * Called only by the database (supabase/migrations/*_push.sql): POST {"notification": id} with the
 * shared secret in x-notify-secret. push_job() says which phones and what, and applies every rule;
 * nothing in the request can name a rider, a phone or a text.
 *
 * Answers 200 {"sent", "gone", "failed"}: how many phones; 400 body; 401 secret; 405 method; 500.
 * Logs say how many and which status, never who, where or what.
 *
 * No Deno or Supabase imports: unit tests run it with fakes (handler.test.ts).
 */
import { pushMessage, type PushRow } from './text.ts'
import { encryptMessage, vapidHeader, type VapidKeys } from './webPush.ts'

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
    fn: 'push_result',
    args: { endpoint: string; gone: boolean },
  ): PromiseLike<{ data: unknown; error: Failure | null }>
}

export interface HandlerOptions {
  admin: AdminClient
  secret: string
  vapid: VapidKeys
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
  send = fetch,
  log = (message) => console.error(message),
}: HandlerOptions): (request: Request) => Promise<Response> {
  const answer = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    })

  async function deliver(row: PushRow): Promise<'sent' | 'gone' | 'failed'> {
    const message = pushMessage(row)
    if (!message) return 'failed'
    try {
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

  return async (request) => {
    if (request.method !== 'POST') return answer(405, { error: 'method' })
    if (!sameText(request.headers.get('x-notify-secret') ?? '', secret)) {
      return answer(401, { error: 'unauthorized' })
    }
    const id = await notificationId(request)
    if (!id) return answer(400, { error: 'body' })

    const { data, error } = await admin.rpc('push_job', { notification: id })
    if (error || !data) {
      log('notify: push_job failed')
      return answer(500, { error: 'database' })
    }
    const results = await Promise.all(data.map(deliver))
    const count = (what: string) => results.filter((result) => result === what).length
    return answer(200, { sent: count('sent'), gone: count('gone'), failed: count('failed') })
  }
}

async function notificationId(request: Request): Promise<string | null> {
  try {
    const { notification } = (await request.json()) as { notification?: unknown }
    return typeof notification === 'string' && UUID.test(notification) ? notification : null
  } catch {
    return null
  }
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
