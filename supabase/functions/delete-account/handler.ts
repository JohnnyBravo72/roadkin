/**
 * delete-account (RK-027): deletes the signed-in rider's account and everything tied to it.
 * docs/ARCHITECTURE.md §6.
 *
 * POST with the rider's session token (Authorization: Bearer …) and the body
 * {"confirm": "delete my account"}. The rider is the one the token belongs to, checked with
 * Supabase Auth; nothing in the request can name another rider.
 *
 *   1. Every Storage file of the rider (public.rider_storage_objects), deleted through the
 *      Storage API. If that fails, the account stays as it is and the rider can try again.
 *   2. The auth user: their sign-in sessions and identities, and the profile (on delete
 *      cascade), go with it.
 *   3. The rider's files once more, in case one was added in the meantime.
 *
 * Answers: 200 {"deleted": true}; 400 confirmation; 401 not a valid session (also when the
 * account is already gone); 403 origin; 405 method; 500 storage | auth | unexpected.
 *
 * This file has no Deno or Supabase imports, so unit tests run it with a fake client
 * (handler.test.ts). index.ts gives it the real one, made with the service role key Supabase
 * provides to Edge Functions; the key never leaves the function.
 */

/** The body that confirms the request (the app sends it once the rider typed the word). */
export const CONFIRMATION = 'delete my account'

/** Files deleted per Storage request. */
export const REMOVE_BATCH = 100

/** An error as supabase-js reports it. */
export interface Failure {
  message?: string
  status?: number
  code?: string
}

export interface StoredObject {
  bucket_id: string
  name: string
}

/** The parts of a service-role Supabase client the function uses (see admin.ts). */
export interface AdminClient {
  auth: {
    getUser(
      token: string,
    ): Promise<{ data: { user: { id: string } | null }; error: Failure | null }>
    admin: {
      deleteUser(id: string): Promise<{ error: Failure | null }>
    }
  }
  rpc(
    fn: 'rider_storage_objects',
    args: { rider: string },
  ): PromiseLike<{ data: StoredObject[] | null; error: Failure | null }>
  storage: {
    from(bucket: string): {
      remove(names: string[]): Promise<{ error: Failure | null }>
    }
  }
}

export interface HandlerOptions {
  admin: AdminClient
  /** Sites whose pages may call the function (the app on GitHub Pages, local development). */
  allowedOrigins: readonly string[]
  /** Where problems are reported (the function's logs). Never personal data: codes only. */
  log?: (message: string) => void
}

type ErrorCode =
  'method' | 'origin' | 'unauthorized' | 'confirmation' | 'storage' | 'auth' | 'unexpected'

/** Thrown inside the handler to answer with an error. */
class Refusal extends Error {
  readonly status: number
  readonly code: ErrorCode
  constructor(status: number, code: ErrorCode) {
    super(code)
    this.status = status
    this.code = code
  }
}

const DEFAULT_ALLOWED_HEADERS = 'authorization, x-client-info, apikey, content-type'

export function createHandler({
  admin,
  allowedOrigins,
  log = (message) => console.error(message),
}: HandlerOptions): (request: Request) => Promise<Response> {
  return async (request) => {
    const origin = request.headers.get('origin')
    const allowed = origin !== null && allowedOrigins.includes(origin)
    const cors: Record<string, string> = { vary: 'Origin' }
    if (allowed) {
      cors['access-control-allow-origin'] = origin
      cors['access-control-allow-methods'] = 'POST, OPTIONS'
      cors['access-control-allow-headers'] =
        request.headers.get('access-control-request-headers') ?? DEFAULT_ALLOWED_HEADERS
      cors['access-control-max-age'] = '86400'
    }

    const answer = (status: number, body: unknown, headers: Record<string, string> = {}) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...cors, 'content-type': 'application/json', ...headers },
      })

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

    try {
      if (request.method !== 'POST') {
        return answer(405, { error: 'method' }, { allow: 'POST, OPTIONS' })
      }
      // Browsers always say where a request comes from: only the app's own pages may ask.
      // (Other callers still need the rider's session token.)
      if (origin !== null && !allowed) throw new Refusal(403, 'origin')

      const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
      if (!token) throw new Refusal(401, 'unauthorized')
      if (!(await confirmed(request))) throw new Refusal(400, 'confirmation')

      const riderId = await riderFromToken(admin, token)
      await deleteFiles(admin, riderId)
      await deleteUser(admin, riderId)
      try {
        await deleteFiles(admin, riderId)
      } catch {
        // The account is gone, so the rider can't try again. A file left now can only be one
        // added during the deletion; it sits in a folder no account owns (ARCHITECTURE.md §6).
        log('delete-account: files added during the deletion could not be deleted')
      }
      return answer(200, { deleted: true })
    } catch (error) {
      if (error instanceof Refusal) {
        if (error.status >= 500) log(`delete-account: ${error.code} step failed`)
        return answer(error.status, { error: error.code })
      }
      log('delete-account: unexpected error')
      return answer(500, { error: 'unexpected' })
    }
  }
}

async function confirmed(request: Request): Promise<boolean> {
  try {
    const body = (await request.json()) as unknown
    return (
      typeof body === 'object' &&
      body !== null &&
      (body as { confirm?: unknown }).confirm === CONFIRMATION
    )
  } catch {
    return false
  }
}

/** The rider the token belongs to: a valid session of an account that still exists. */
async function riderFromToken(admin: AdminClient, token: string): Promise<string> {
  const { data, error } = await admin.auth.getUser(token)
  if (data.user && !error) return data.user.id
  // Auth answered "no": expired, signed out, not a rider's token, or the account is gone.
  const status = error?.status ?? 0
  if (!error || (status >= 400 && status < 500)) throw new Refusal(401, 'unauthorized')
  throw new Refusal(500, 'auth')
}

/** Deletes every Storage file of the rider, in every bucket. */
async function deleteFiles(admin: AdminClient, riderId: string): Promise<void> {
  const { data, error } = await admin.rpc('rider_storage_objects', { rider: riderId })
  if (error || !data) throw new Refusal(500, 'storage')

  const byBucket = new Map<string, string[]>()
  for (const { bucket_id, name } of data) {
    byBucket.set(bucket_id, [...(byBucket.get(bucket_id) ?? []), name])
  }
  for (const [bucket, names] of byBucket) {
    for (let i = 0; i < names.length; i += REMOVE_BATCH) {
      const { error: removeError } = await admin.storage
        .from(bucket)
        .remove(names.slice(i, i + REMOVE_BATCH))
      if (removeError) throw new Refusal(500, 'storage')
    }
  }
}

async function deleteUser(admin: AdminClient, riderId: string): Promise<void> {
  const { error } = await admin.auth.admin.deleteUser(riderId)
  // Already gone (deleted from another device a moment ago): that's what was asked for.
  if (error && error.status !== 404) throw new Refusal(500, 'auth')
}
