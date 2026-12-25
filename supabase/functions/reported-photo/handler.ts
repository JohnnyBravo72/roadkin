/**
 * reported-photo (M9b task 6, part 2, D83): opens the photo a report holds for a moderator, with
 * a link valid for 60 seconds. docs/ARCHITECTURE.md §5.
 *
 * The project owner's two rules (24 Dec 2026): each opening is in the audit log (who, which report,
 * when; never the photo), and a reported photo opens only through a link valid for at most 60
 * seconds. Moderators have no read rule on the chat-photos bucket, so this is the only way in.
 *
 * POST {"report": id} from the app's own pages, with the moderator's session. The database decides
 * everything with that session (open_reported_photo: a moderator with the second factor, never
 * their own case; it writes the audit entry and names the file); this function only turns the name
 * into a 60-second link with the service role. Nothing in the request names a file.
 *
 * Answers 200 {"url", "expires_in": 60}; 400 body; 401 no session; 403 not a moderator with the
 * code, or another site; 404 none (no photo held, or a report about the caller); 405 method; 500.
 * Logs say what happened, never who, which report or which file.
 *
 * No Deno or Supabase imports: unit tests run it with fakes (handler.test.ts).
 */

/** How long a link to a reported photo works. */
export const LINK_SECONDS = 60

export type Opened =
  | { ok: true; path: string | null }
  | { ok: false; refused: 'unauthorized' | 'forbidden' | 'failed' }

export interface Services {
  /** open_reported_photo(report), called with the moderator's own session token. */
  open(token: string, report: string): Promise<Opened>
  /** A link to a chat-photos file valid for `seconds`, made with the service role. */
  sign(path: string, seconds: number): Promise<string | null>
}

export interface HandlerOptions {
  services: Services
  /** Sites whose pages may call the function (the app on GitHub Pages, local development). */
  allowedOrigins: readonly string[]
  log?: (message: string) => void
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const DEFAULT_ALLOWED_HEADERS = 'authorization, x-client-info, apikey, content-type'

export function createHandler({
  services,
  allowedOrigins,
  log = (message) => console.log(message),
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
    const answer = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), {
        status,
        // The link is for this one opening: nobody keeps the answer.
        headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' },
      })

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method !== 'POST') return answer(405, { error: 'method' })
    // Browsers always say where a request comes from: only the app's own pages may ask.
    if (origin !== null && !allowed) return answer(403, { error: 'origin' })

    const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
    if (!token) return answer(401, { error: 'unauthorized' })
    const report = await reportOf(request)
    if (!report) return answer(400, { error: 'body' })

    const opened = await services.open(token, report)
    if (!opened.ok) {
      if (opened.refused === 'failed') log('reported-photo: the database could not say')
      const status = { unauthorized: 401, forbidden: 403, failed: 500 }[opened.refused]
      return answer(status, { error: opened.refused })
    }
    if (!opened.path) return answer(404, { error: 'none' })
    const url = await services.sign(opened.path, LINK_SECONDS)
    if (!url) {
      log('reported-photo: no link could be made')
      return answer(500, { error: 'storage' })
    }
    log('reported-photo: opened one')
    return answer(200, { url, expires_in: LINK_SECONDS })
  }
}

async function reportOf(request: Request): Promise<string | null> {
  try {
    const body = (await request.json()) as { report?: unknown } | null
    return typeof body?.report === 'string' && UUID.test(body.report) ? body.report : null
  } catch {
    return null
  }
}
