import type { Page, Request, Route } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import { RIDER } from './supabaseMock'

/** localStorage key for "asked for a name on this phone" (src/features/kin/nameAsked.ts). */
const NAME_ASKED_KEY = 'roadkin.nameAsked'

/**
 * The rider's profile and the avatars bucket, answered inside the test like Supabase's REST
 * and Storage APIs, with the same rules as supabase/migrations/*_profile_photos.sql: photos
 * only in the rider's own folder as avatar-<number>.webp|.jpg, at most two at a time, 512 KB
 * at most, WebP or JPEG only; set_handle() with the rules of *_kin_requests.sql; answer_find_me()
 * as in *_find_me_asked.sql. The row has no motorcycle or fuel range: the app stopped using
 * them in M4 (task 4 drops the columns). Use together with mockSupabaseAuth (sign-in). The rider has answered
 * Ask once unless a test passes find_me_asked_at, age_confirmed_at or display_name: null.
 */

export interface ProfileRow {
  id: string
  display_name: string | null
  handle: string
  handle_changed_at: string | null
  avatar_path: string | null
  profile_visibility: string
  location_visibility: string
  quest_progress_visibility: string
  findable_by: string
  bikes_visibility: string
  /** My rides, and Hide ride start and end near home (M8 task 5). */
  rides_visibility: string
  hide_ride_ends: boolean
  find_me_asked_at: string | null
  age_confirmed_at: string | null
  /** Settings › Privacy › Direct messages (M7 task 13). */
  direct_messages: boolean
}

/** @handles another rider already has, and ones RoadKin keeps (set_handle() refuses both). */
export const TAKEN_HANDLE = 'elina'
export const RESERVED_HANDLE = 'roadkin'
const HANDLE_FORMAT = /^[a-z][a-z0-9_.]{1,18}[a-z0-9_]$/
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000

export interface StoredFile {
  bytes: Buffer
  contentType: string
}

export interface ProfileServer {
  row: ProfileRow
  /** The avatars bucket: path → file. */
  files: Map<string, StoredFile>
  /** Every upload Storage accepted, in order. */
  uploads: ({ path: string } & StoredFile)[]
  /** Makes the next profile save fail like a dropped connection. */
  failNextSave: () => void
  /** Every PATCH of the profile, in order: the columns it changed. */
  saves: Partial<ProfileRow>[]
  /** Every answer to "Can riders find you by name?", in order. */
  findMeAnswers: boolean[]
}

export const MAX_PHOTO_BYTES = 512 * 1024
const ownPhotoName = new RegExp(`^${RIDER.id}/avatar-[0-9]{1,20}\\.(webp|jpg)$`)

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

function json(route: Route, status: number, body: unknown) {
  return route.fulfill({
    status,
    headers: CORS,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })
}

/** A Storage-style refusal. */
function refuse(route: Route, status: number, error: string, message: string) {
  return json(route, status, { statusCode: String(status), error, message })
}

/** The file inside a multipart upload (supabase-js sends Blobs as form data), or the raw body. */
export function uploadedFile(request: Request): StoredFile {
  const body = request.postDataBuffer() ?? Buffer.alloc(0)
  const type = request.headers()['content-type'] ?? ''
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/.exec(type)
  if (!boundary) return { bytes: body, contentType: type }
  const delimiter = Buffer.from(`--${boundary[1] ?? boundary[2]}`)
  let start = body.indexOf(delimiter)
  while (start !== -1) {
    const next = body.indexOf(delimiter, start + delimiter.length)
    if (next === -1) break
    const part = body.subarray(start + delimiter.length + 2, next - 2) // without the CRLFs
    const split = part.indexOf('\r\n\r\n')
    const headers = part.subarray(0, split).toString('latin1')
    if (/filename=/i.test(headers)) {
      const contentType = /content-type:\s*([^\r\n]+)/i.exec(headers)?.[1].trim() ?? ''
      return { bytes: Buffer.from(part.subarray(split + 4)), contentType }
    }
    start = next
  }
  return { bytes: Buffer.alloc(0), contentType: '' }
}

export async function mockProfileServer(
  page: Page,
  initial: Partial<ProfileRow> = {},
  files: Record<string, StoredFile> = {},
): Promise<ProfileServer> {
  let saveFails = false
  if (initial.display_name === undefined) {
    await page.addInitScript(([key, id]) => localStorage.setItem(key, id), [
      NAME_ASKED_KEY,
      RIDER.id,
    ] as const)
  }
  const server: ProfileServer = {
    row: {
      id: RIDER.id,
      display_name: null,
      handle: 'rider_k7qm4x',
      handle_changed_at: null,
      avatar_path: null,
      profile_visibility: 'private',
      location_visibility: 'kin',
      quest_progress_visibility: 'kin',
      findable_by: 'link',
      bikes_visibility: 'nobody',
      rides_visibility: 'nobody',
      hide_ride_ends: true,
      find_me_asked_at: '2026-12-02T09:00:00Z',
      age_confirmed_at: '2026-12-02T09:00:00Z',
      direct_messages: true,
      ...initial,
    },
    files: new Map(Object.entries(files)),
    uploads: [],
    failNextSave: () => {
      saveFails = true
    },
    saves: [],
    findMeAnswers: [],
  }

  const inFolder = (prefix: string) =>
    [...server.files.keys()].filter((path) => path.startsWith(`${prefix}/`))

  // Registered after mockSupabaseAuth, so it sees requests first and passes on the rest.
  await page.route(`${FAKE_SUPABASE_URL}/**`, async (route) => {
    const request = route.request()
    const method = request.method()
    const { pathname, searchParams } = new URL(request.url())
    if (!pathname.startsWith('/rest/v1/') && !pathname.startsWith('/storage/v1/')) {
      return route.fallback()
    }
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })

    // ---------- REST ----------
    if (pathname === '/rest/v1/rpc/my_profile' && method === 'POST') {
      return json(route, 200, [server.row])
    }
    if (pathname === '/rest/v1/rpc/set_handle' && method === 'POST') {
      const { handle } = request.postDataJSON() as { handle: string }
      const wanted = handle.trim().toLowerCase().replace(/^@+/, '')
      const refuseHandle = (rule: string) =>
        json(route, 400, { code: '22023', message: `profile.${rule}` })
      if (!HANDLE_FORMAT.test(wanted) || wanted.includes('..')) return refuseHandle('handle_format')
      if (wanted === server.row.handle) return json(route, 200, wanted)
      if (wanted === RESERVED_HANDLE) return refuseHandle('handle_reserved')
      const changed = server.row.handle_changed_at
      if (changed && Date.now() - Date.parse(changed) < THIRTY_DAYS_MS) {
        return refuseHandle('handle_too_soon')
      }
      if (wanted === TAKEN_HANDLE) return refuseHandle('handle_taken')
      server.row.handle = wanted
      server.row.handle_changed_at = new Date().toISOString()
      return json(route, 200, wanted)
    }
    if (pathname === '/rest/v1/rpc/confirm_age' && method === 'POST') {
      server.row.age_confirmed_at ??= new Date().toISOString()
      return route.fulfill({ status: 204, headers: CORS })
    }
    if (pathname === '/rest/v1/rpc/answer_find_me' && method === 'POST') {
      const { find_me } = request.postDataJSON() as { find_me: boolean }
      server.findMeAnswers.push(find_me)
      if (find_me) server.row.findable_by = 'everyone'
      server.row.find_me_asked_at ??= new Date().toISOString()
      return json(route, 200, server.row.findable_by)
    }
    if (pathname === '/rest/v1/profiles' && method === 'PATCH') {
      if (searchParams.get('id') !== `eq.${RIDER.id}`) return json(route, 200, [])
      if (saveFails) {
        saveFails = false
        return route.abort('internetdisconnected')
      }
      const changes = request.postDataJSON() as Partial<ProfileRow>
      const path = changes.avatar_path
      if (path !== undefined && path !== null && !ownPhotoName.test(path)) {
        return json(route, 400, { code: '23514', message: 'violates check constraint' })
      }
      server.saves.push(changes)
      Object.assign(server.row, changes)
      return route.fulfill({ status: 204, headers: CORS })
    }

    // ---------- Storage ----------
    if (pathname === '/storage/v1/object/list/avatars' && method === 'POST') {
      const { prefix } = request.postDataJSON() as { prefix: string }
      return json(
        route,
        200,
        inFolder(prefix).map((path) => ({
          name: path.slice(prefix.length + 1),
          id: path,
          metadata: { size: server.files.get(path)?.bytes.length },
        })),
      )
    }
    if (pathname === '/storage/v1/object/avatars' && method === 'DELETE') {
      const { prefixes } = request.postDataJSON() as { prefixes: string[] }
      const removed = prefixes.filter(
        (path) => path.startsWith(`${RIDER.id}/`) && server.files.delete(path),
      )
      return json(
        route,
        200,
        removed.map((name) => ({ name })),
      )
    }
    const object = /^\/storage\/v1\/object\/avatars\/(.+)$/.exec(pathname)
    if (object) {
      const path = decodeURIComponent(object[1])
      if (method === 'GET') {
        const file = server.files.get(path)
        if (!file) return refuse(route, 400, 'not_found', 'Object not found')
        return route.fulfill({
          status: 200,
          headers: CORS,
          contentType: file.contentType,
          body: file.bytes,
        })
      }
      if (method === 'POST') {
        const file = uploadedFile(request)
        if (!ownPhotoName.test(path) || inFolder(RIDER.id).length >= 2 || server.files.has(path)) {
          return refuse(route, 403, 'Unauthorized', 'new row violates row-level security policy')
        }
        if (file.bytes.length > MAX_PHOTO_BYTES) {
          return refuse(
            route,
            413,
            'Payload too large',
            'The object exceeded the maximum allowed size',
          )
        }
        if (!['image/webp', 'image/jpeg'].includes(file.contentType)) {
          return refuse(
            route,
            415,
            'invalid_mime_type',
            `mime type ${file.contentType} is not supported`,
          )
        }
        server.files.set(path, file)
        server.uploads.push({ path, ...file })
        return json(route, 200, { Key: `avatars/${path}`, Id: path })
      }
    }
    // Everything else: mockSupabaseAuth answers what every signed-in screen asks for (the
    // Friends requests, the main bike) and refuses the rest.
    return route.fallback()
  })

  return server
}
