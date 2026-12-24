/**
 * chat-photo-cleanup (M9b task 3, D83): deletes the chat photo files nothing uses any more.
 * docs/ARCHITECTURE.md §5.
 *
 * Called only by the database (supabase/migrations/*_chat_photos.sql: every 10 minutes, when there
 * is something to delete), with its own secret in x-cleanup-secret. The database alone decides
 * which files go: chat_photo_files_to_delete names them (their message was deleted or has gone,
 * or they were never sent; never a file a message still shows, a report holds or that was uploaded
 * in the last 15 minutes), and chat_photo_files_in_use looks at them again. If that finds any in
 * use, nothing is deleted. Nothing in the request names a file: all it may ask is a dry run
 * ({"dry_run": true}), which deletes nothing and says how many files would go.
 *
 * Answers 200 {"deleted", "failed"}, or for a dry run {"dry_run": true, "would_delete", "in_use"};
 * 401 secret; 405 method; 500 database, in_use or failed deletes. Logs counts only, never a name.
 *
 * No Deno or Supabase imports: unit tests run it with fakes (handler.test.ts).
 */

interface Failure {
  message?: string
}

/** The parts of a service-role Supabase client the function uses (see admin.ts). */
export interface AdminClient {
  rpc(
    fn: 'chat_photo_files_to_delete',
    args: { batch: number },
  ): PromiseLike<{ data: { name: string }[] | null; error: Failure | null }>
  rpc(
    fn: 'chat_photo_files_in_use',
    args: { names: string[] },
  ): PromiseLike<{ data: number | null; error: Failure | null }>
  storage: {
    from(bucket: string): {
      remove(names: string[]): PromiseLike<{ data: unknown[] | null; error: Failure | null }>
    }
  }
}

export interface HandlerOptions {
  admin: AdminClient
  secret: string
  /** The function's logs: counts only. */
  log?: (message: string) => void
}

const BUCKET = 'chat-photos'
/** Files asked for at a time, and at most this many rounds a call; the next call takes the rest. */
const BATCH = 500
const ROUNDS = 10
/** The most a dry run looks at (the database's own limit). */
const DRY_RUN_BATCH = 1000
/** Files per Storage delete. */
const REMOVE_BATCH = 100

export function createHandler({
  admin,
  secret,
  log = (message) => console.log(message),
}: HandlerOptions): (request: Request) => Promise<Response> {
  const answer = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    })

  /** The files the database says may go, or null when it can't say. */
  async function filesToDelete(batch: number): Promise<string[] | null> {
    const { data, error } = await admin.rpc('chat_photo_files_to_delete', { batch })
    return error || !data ? null : data.map((row) => row.name)
  }

  /** How many of these the database finds still in use, or null when it can't say. */
  async function inUse(names: string[]): Promise<number | null> {
    const { data, error } = await admin.rpc('chat_photo_files_in_use', { names })
    return error || typeof data !== 'number' ? null : data
  }

  async function dryRun(): Promise<Response> {
    const names = await filesToDelete(DRY_RUN_BATCH)
    const used = names && (await inUse(names))
    if (!names || used === null) {
      log('chat-photo-cleanup: dry run, the database could not say')
      return answer(500, { error: 'database' })
    }
    const wouldDelete = names.length - used
    log(`chat-photo-cleanup: dry run, ${wouldDelete} would go, ${used} in use`)
    return answer(200, { dry_run: true, would_delete: wouldDelete, in_use: used })
  }

  return async (request) => {
    if (request.method !== 'POST') return answer(405, { error: 'method' })
    if (!sameText(request.headers.get('x-cleanup-secret') ?? '', secret)) {
      return answer(401, { error: 'unauthorized' })
    }
    if (await asksDryRun(request)) return dryRun()

    let deleted = 0
    let failed = 0
    for (let round = 0; round < ROUNDS; round += 1) {
      const names = await filesToDelete(BATCH)
      if (!names) {
        log(`chat-photo-cleanup: the database could not say; deleted ${deleted}, failed ${failed}`)
        return answer(500, { error: 'database', deleted, failed })
      }
      if (names.length === 0) break
      const used = await inUse(names)
      if (used !== 0) {
        log(
          used === null
            ? `chat-photo-cleanup: the second look failed; deleted ${deleted}, failed ${failed}`
            : `chat-photo-cleanup: ${used} of ${names.length} still in use, none deleted; deleted ${deleted} before`,
        )
        return answer(500, { error: used === null ? 'database' : 'in_use', deleted, failed })
      }

      let gone = 0
      for (let i = 0; i < names.length; i += REMOVE_BATCH) {
        const part = names.slice(i, i + REMOVE_BATCH)
        const { data, error } = await admin.storage.from(BUCKET).remove(part)
        if (error) failed += part.length
        else gone += data?.length ?? 0
      }
      deleted += gone
      // The database names what is left again next time; never go round on the same files now.
      if (failed > 0 || gone === 0 || names.length < BATCH) break
    }

    log(`chat-photo-cleanup: deleted ${deleted}, failed ${failed}`)
    return answer(failed > 0 ? 500 : 200, { deleted, failed })
  }
}

/** Only {"dry_run": true} asks for one; any other body, or none, is the real run. */
async function asksDryRun(request: Request): Promise<boolean> {
  try {
    const body = (await request.json()) as Record<string, unknown> | null
    return body?.dry_run === true
  } catch {
    return false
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
