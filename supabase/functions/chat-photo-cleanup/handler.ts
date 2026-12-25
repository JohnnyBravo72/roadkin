/**
 * chat-photo-cleanup (M9b task 3, D83; check-in photos from M10 task 5): deletes the chat and
 * check-in photo files nothing keeps any more. docs/ARCHITECTURE.md §5.
 *
 * Called only by the database (supabase/migrations/*_chat_photos.sql and *_checkin_review.sql: every
 * 10 minutes, when there is something to delete), with its own secret in x-cleanup-secret. The
 * database alone decides which files go, for each bucket in two looks written apart:
 * - chat photos: chat_photo_files_to_delete names them (their message was deleted or has gone, or
 *   they were never sent; never a file a message still shows, a report holds or that was uploaded
 *   in the last 15 minutes), and chat_photo_files_in_use looks at them again;
 * - check-in photos: checkin_photo_files_to_delete names them (check-ins a review rejected 30 days
 *   ago or more, while no report about them is open), and checkin_photo_files_in_use looks again.
 * If a second look finds any still kept, nothing more is deleted from that bucket in this call.
 * Nothing in the request names a file: all it may ask is a dry run ({"dry_run": true}), which
 * deletes nothing and says how many files would go.
 *
 * Answers 200 {"deleted", "failed", "chat": {...}, "checkin": {...}}, or for a dry run
 * {"dry_run": true, "would_delete", "in_use", "chat": {...}, "checkin": {...}}; 401 secret;
 * 405 method; 500 database, in_use or failed deletes (with "error" and the counts). Logs counts
 * only, never a name.
 *
 * No Deno or Supabase imports: unit tests run it with fakes (handler.test.ts).
 */

interface Failure {
  message?: string
}

/** The parts of a service-role Supabase client the function uses (see admin.ts). */
export interface AdminClient {
  rpc(
    fn: 'chat_photo_files_to_delete' | 'checkin_photo_files_to_delete',
    args: { batch: number },
  ): PromiseLike<{ data: { name: string }[] | null; error: Failure | null }>
  rpc(
    fn: 'chat_photo_files_in_use' | 'checkin_photo_files_in_use',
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

/** Each bucket, and the database's two looks at it. */
const SETS = [
  {
    key: 'chat',
    label: 'chat photos',
    bucket: 'chat-photos',
    toDelete: 'chat_photo_files_to_delete',
    inUse: 'chat_photo_files_in_use',
  },
  {
    key: 'checkin',
    label: 'check-in photos',
    bucket: 'checkin-photos',
    toDelete: 'checkin_photo_files_to_delete',
    inUse: 'checkin_photo_files_in_use',
  },
] as const

type PhotoSet = (typeof SETS)[number]
type SetKey = PhotoSet['key']
type Problem = 'database' | 'in_use'

interface Outcome {
  deleted: number
  failed: number
  error?: Problem
}

/** Files asked for at a time, and at most this many rounds a bucket; the next call takes the rest. */
const BATCH = 500
const ROUNDS = 10
/** The most a dry run looks at in a bucket (the database's own limit). */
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
  async function filesToDelete(set: PhotoSet, batch: number): Promise<string[] | null> {
    const { data, error } = await admin.rpc(set.toDelete, { batch })
    return error || !data ? null : data.map((row) => row.name)
  }

  /** How many of these the database finds still kept, or null when it can't say. */
  async function inUse(set: PhotoSet, names: string[]): Promise<number | null> {
    const { data, error } = await admin.rpc(set.inUse, { names })
    return error || typeof data !== 'number' ? null : data
  }

  async function dryRun(): Promise<Response> {
    let wouldDelete = 0
    let used = 0
    const sets: Partial<Record<SetKey, { would_delete: number; in_use: number }>> = {}
    for (const set of SETS) {
      const names = await filesToDelete(set, DRY_RUN_BATCH)
      const kept = names && (await inUse(set, names))
      if (!names || kept === null) {
        log(`chat-photo-cleanup: dry run, the database could not say about ${set.label}`)
        return answer(500, { error: 'database' })
      }
      sets[set.key] = { would_delete: names.length - kept, in_use: kept }
      wouldDelete += names.length - kept
      used += kept
      log(
        `chat-photo-cleanup: dry run, ${set.label}: ${names.length - kept} would go, ${kept} in use`,
      )
    }
    return answer(200, { dry_run: true, would_delete: wouldDelete, in_use: used, ...sets })
  }

  /** Deletes what the database names in one bucket, as long as both looks agree. */
  async function clean(set: PhotoSet): Promise<Outcome> {
    let deleted = 0
    let failed = 0
    for (let round = 0; round < ROUNDS; round += 1) {
      const names = await filesToDelete(set, BATCH)
      if (!names) {
        log(`chat-photo-cleanup: ${set.label}: the database could not say`)
        return { deleted, failed, error: 'database' }
      }
      if (names.length === 0) break
      const used = await inUse(set, names)
      if (used !== 0) {
        log(
          used === null
            ? `chat-photo-cleanup: ${set.label}: the second look failed`
            : `chat-photo-cleanup: ${set.label}: ${used} of ${names.length} still in use, none deleted`,
        )
        return { deleted, failed, error: used === null ? 'database' : 'in_use' }
      }

      let gone = 0
      for (let i = 0; i < names.length; i += REMOVE_BATCH) {
        const part = names.slice(i, i + REMOVE_BATCH)
        const { data, error } = await admin.storage.from(set.bucket).remove(part)
        if (error) failed += part.length
        else gone += data?.length ?? 0
      }
      deleted += gone
      // The database names what is left again next time; never go round on the same files now.
      if (failed > 0 || gone === 0 || names.length < BATCH) break
    }
    return { deleted, failed }
  }

  return async (request) => {
    if (request.method !== 'POST') return answer(405, { error: 'method' })
    if (!sameText(request.headers.get('x-cleanup-secret') ?? '', secret)) {
      return answer(401, { error: 'unauthorized' })
    }
    if (await asksDryRun(request)) return dryRun()

    let deleted = 0
    let failed = 0
    let problem: Problem | undefined
    const sets: Partial<Record<SetKey, Outcome>> = {}
    // Each bucket on its own: a problem with one never deletes from it, nor stops the other.
    for (const set of SETS) {
      const outcome = await clean(set)
      sets[set.key] = outcome
      deleted += outcome.deleted
      failed += outcome.failed
      problem ??= outcome.error
      log(`chat-photo-cleanup: ${set.label}: deleted ${outcome.deleted}, failed ${outcome.failed}`)
    }

    const body = { ...(problem ? { error: problem } : {}), deleted, failed, ...sets }
    return answer(problem || failed > 0 ? 500 : 200, body)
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
