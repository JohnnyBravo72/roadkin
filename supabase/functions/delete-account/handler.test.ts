import { describe, expect, it, vi } from 'vitest'
import {
  CONFIRMATION,
  createHandler,
  REMOVE_BATCH,
  type AdminClient,
  type Failure,
  type StoredObject,
} from './handler.ts'

/**
 * The delete-account Edge Function against a fake Supabase (no network): who may delete, what
 * is deleted and in which order, and what happens when a step fails.
 */

const RIDER = '00000000-0000-4000-8000-0000000000d1'
const OTHER_RIDER = '00000000-0000-4000-8000-0000000000e1'
const TOKEN = 'rider-session-token'
const APP = 'https://johnnybravo72.github.io'
const FUNCTION_URL = 'https://project.supabase.co/functions/v1/delete-account'

const RIDER_FILES: StoredObject[] = [
  { bucket_id: 'avatars', name: `${RIDER}/avatar-1764000000000.webp` },
  { bucket_id: 'avatars', name: `${RIDER}/avatar-1764000000500.jpg` },
  // A bike photo sits one folder deeper (M4): <rider>/<bike>/<milliseconds>.webp.
  {
    bucket_id: 'bike-photos',
    name: `${RIDER}/00000000-0000-4000-8000-0000000000b1/1765000000000.webp`,
  },
  { bucket_id: 'ride-photos', name: `${RIDER}/ride-1.jpg` },
]
const OTHER_FILES: StoredObject[] = [
  { bucket_id: 'avatars', name: `${OTHER_RIDER}/avatar-1764000000000.webp` },
]

/** A fake service-role client: one rider (RIDER, signed in with TOKEN) and their files. */
function fakeSupabase(files: StoredObject[] = [...RIDER_FILES, ...OTHER_FILES]) {
  const steps: string[] = []
  const stored = [...files]
  const ownedBy = (rider: string) => stored.filter((file) => file.name.startsWith(`${rider}/`))
  let userExists = true

  const admin: AdminClient = {
    auth: {
      getUser: vi.fn(async (token: string) => {
        steps.push('check session')
        return token === TOKEN && userExists
          ? { data: { user: { id: RIDER } }, error: null }
          : { data: { user: null }, error: { status: 403, code: 'bad_jwt' } as Failure }
      }),
      admin: {
        deleteUser: vi.fn(async (id: string) => {
          steps.push(`delete user ${id}`)
          userExists = false
          return { error: null }
        }),
      },
    },
    rpc: vi.fn(async (_fn: 'rider_storage_objects', { rider }: { rider: string }) => {
      steps.push(`list files of ${rider}`)
      return { data: ownedBy(rider), error: null }
    }),
    storage: {
      from: (bucket: string) => ({
        remove: vi.fn(async (names: string[]) => {
          steps.push(`remove ${names.length} from ${bucket}`)
          for (const name of names) {
            const at = stored.findIndex((file) => file.bucket_id === bucket && file.name === name)
            if (at !== -1) stored.splice(at, 1)
          }
          return { error: null }
        }),
      }),
    },
  }
  return { admin, steps, stored, ownedBy }
}

function handlerFor(admin: AdminClient) {
  const log = vi.fn<(message: string) => void>()
  const handle = createHandler({ admin, allowedOrigins: [APP, 'http://localhost:5173'], log })
  return { handle, log }
}

interface RequestOptions {
  method?: string
  origin?: string | null
  token?: string | null
  body?: unknown
  headers?: Record<string, string>
}

function request({
  method = 'POST',
  origin = APP,
  token = TOKEN,
  body = { confirm: CONFIRMATION },
  headers = {},
}: RequestOptions = {}) {
  const all = new Headers(headers)
  if (origin !== null) all.set('origin', origin)
  if (token !== null) all.set('authorization', `Bearer ${token}`)
  const hasBody = method !== 'GET' && method !== 'OPTIONS'
  return new Request(FUNCTION_URL, {
    method,
    headers: all,
    body: hasBody ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  })
}

async function json(response: Response) {
  return (await response.json()) as Record<string, unknown>
}

describe('delete-account', () => {
  it('deletes every file of the rider in every bucket, then the account, then checks again', async () => {
    const { admin, steps, stored } = fakeSupabase()
    const { handle, log } = handlerFor(admin)

    const response = await handle(request())

    expect(response.status).toBe(200)
    expect(await json(response)).toEqual({ deleted: true })
    expect(steps).toEqual([
      'check session',
      `list files of ${RIDER}`,
      'remove 2 from avatars',
      'remove 1 from bike-photos',
      'remove 1 from ride-photos',
      `delete user ${RIDER}`,
      `list files of ${RIDER}`,
    ])
    expect(admin.auth.getUser).toHaveBeenCalledWith(TOKEN)
    // Only the other rider's photo is left.
    expect(stored).toEqual(OTHER_FILES)
    expect(log).not.toHaveBeenCalled()
  })

  it('answers the app with CORS headers for its own site', async () => {
    const { admin } = fakeSupabase()
    const { handle } = handlerFor(admin)
    const response = await handle(request())
    expect(response.headers.get('access-control-allow-origin')).toBe(APP)
    expect(response.headers.get('vary')).toBe('Origin')
    expect(response.headers.get('content-type')).toBe('application/json')
  })

  it('deletes only the rider the session belongs to, whatever the request says', async () => {
    const { admin, stored } = fakeSupabase()
    const { handle } = handlerFor(admin)

    const response = await handle(
      request({ body: { confirm: CONFIRMATION, rider: OTHER_RIDER, user_id: OTHER_RIDER } }),
    )

    expect(response.status).toBe(200)
    expect(admin.auth.admin.deleteUser).toHaveBeenCalledTimes(1)
    expect(admin.auth.admin.deleteUser).toHaveBeenCalledWith(RIDER)
    expect(admin.rpc).not.toHaveBeenCalledWith('rider_storage_objects', { rider: OTHER_RIDER })
    expect(stored).toEqual(OTHER_FILES)
  })

  it(`deletes many files in batches of ${REMOVE_BATCH}`, async () => {
    const many = Array.from({ length: 250 }, (_, i) => ({
      bucket_id: 'avatars',
      name: `${RIDER}/file-${i}.webp`,
    }))
    const { admin, steps, stored } = fakeSupabase(many)
    const { handle } = handlerFor(admin)

    expect((await handle(request())).status).toBe(200)
    expect(steps.filter((step) => step.startsWith('remove'))).toEqual([
      'remove 100 from avatars',
      'remove 100 from avatars',
      'remove 50 from avatars',
    ])
    expect(stored).toEqual([])
  })

  it('a rider with no files is deleted too', async () => {
    const { admin, steps } = fakeSupabase(OTHER_FILES)
    const { handle } = handlerFor(admin)
    expect((await handle(request())).status).toBe(200)
    expect(steps).toContain(`delete user ${RIDER}`)
    expect(steps.some((step) => step.startsWith('remove'))).toBe(false)
  })

  it('also deletes a file added while the account was being deleted', async () => {
    const { admin, stored } = fakeSupabase()
    const deleteUser = admin.auth.admin.deleteUser
    admin.auth.admin.deleteUser = async (id) => {
      // Another phone of the rider uploads a photo in this very moment.
      stored.push({ bucket_id: 'avatars', name: `${RIDER}/avatar-1764000009999.webp` })
      return deleteUser(id)
    }
    const { handle } = handlerFor(admin)

    expect((await handle(request())).status).toBe(200)
    expect(stored).toEqual(OTHER_FILES)
  })

  describe('who may ask', () => {
    it('lets the app ask first (CORS preflight)', async () => {
      const { admin } = fakeSupabase()
      const { handle } = handlerFor(admin)
      const response = await handle(
        request({
          method: 'OPTIONS',
          headers: { 'access-control-request-headers': 'authorization, apikey, x-client-info' },
        }),
      )
      expect(response.status).toBe(204)
      expect(response.headers.get('access-control-allow-origin')).toBe(APP)
      expect(response.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS')
      expect(response.headers.get('access-control-allow-headers')).toBe(
        'authorization, apikey, x-client-info',
      )
      expect(admin.auth.getUser).not.toHaveBeenCalled()
    })

    it('other sites get no CORS permission, and their requests are refused', async () => {
      const { admin, stored } = fakeSupabase()
      const { handle } = handlerFor(admin)

      const preflight = await handle(request({ method: 'OPTIONS', origin: 'https://evil.test' }))
      expect(preflight.headers.get('access-control-allow-origin')).toBeNull()

      const response = await handle(request({ origin: 'https://evil.test' }))
      expect(response.status).toBe(403)
      expect(await json(response)).toEqual({ error: 'origin' })
      expect(response.headers.get('access-control-allow-origin')).toBeNull()
      expect(admin.auth.getUser).not.toHaveBeenCalled()
      expect(stored).toHaveLength(RIDER_FILES.length + OTHER_FILES.length)
    })

    it('a request without an Origin (not from a browser) still needs the session', async () => {
      const { admin } = fakeSupabase()
      const { handle } = handlerFor(admin)
      expect((await handle(request({ origin: null, token: 'made-up' }))).status).toBe(401)
      const response = await handle(request({ origin: null }))
      expect(response.status).toBe(200)
      expect(response.headers.get('access-control-allow-origin')).toBeNull()
    })

    it('only POST', async () => {
      const { admin } = fakeSupabase()
      const { handle } = handlerFor(admin)
      for (const method of ['GET', 'PUT', 'DELETE']) {
        const response = await handle(request({ method }))
        expect(response.status, method).toBe(405)
        expect(response.headers.get('allow')).toBe('POST, OPTIONS')
      }
      expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled()
    })

    it('without a session token: 401 and nothing deleted', async () => {
      const { admin } = fakeSupabase()
      const { handle } = handlerFor(admin)
      const response = await handle(request({ token: null }))
      expect(response.status).toBe(401)
      expect(await json(response)).toEqual({ error: 'unauthorized' })
      expect(admin.auth.getUser).not.toHaveBeenCalled()
      expect(admin.rpc).not.toHaveBeenCalled()
    })

    it('a token that is not a valid session (expired, made up, the public key): 401', async () => {
      const { admin } = fakeSupabase()
      const { handle } = handlerFor(admin)
      for (const token of ['expired-token', 'e2e-anon-key']) {
        const response = await handle(request({ token }))
        expect(response.status, token).toBe(401)
      }
      expect(admin.rpc).not.toHaveBeenCalled()
      expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled()
    })

    it('an account that is already deleted: 401 (the app then signs out)', async () => {
      const { admin } = fakeSupabase()
      const { handle } = handlerFor(admin)
      expect((await handle(request())).status).toBe(200)
      // The same session again, as when the first answer was lost on the way.
      const again = await handle(request())
      expect(again.status).toBe(401)
      expect(admin.auth.admin.deleteUser).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['no body', undefined],
      ['an empty object', {}],
      ['another word', { confirm: 'yes' }],
      ['the confirmation in other capitals', { confirm: CONFIRMATION.toUpperCase() }],
      ['not JSON', 'confirm=delete my account'],
    ])('without the confirmation (%s): 400 and nothing deleted', async (_case, body) => {
      const { admin } = fakeSupabase()
      const { handle } = handlerFor(admin)
      const response = await handle(request({ body: body ?? '' }))
      expect(response.status).toBe(400)
      expect(await json(response)).toEqual({ error: 'confirmation' })
      expect(admin.rpc).not.toHaveBeenCalled()
      expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled()
    })
  })

  describe('when a step fails', () => {
    it('Supabase Auth cannot be reached: 500, nothing deleted', async () => {
      const { admin } = fakeSupabase()
      admin.auth.getUser = async () => ({
        data: { user: null },
        error: { status: 0, message: 'fetch failed' },
      })
      const { handle } = handlerFor(admin)
      const response = await handle(request())
      expect(response.status).toBe(500)
      expect(await json(response)).toEqual({ error: 'auth' })
      expect(admin.rpc).not.toHaveBeenCalled()
    })

    it('the files cannot be listed: 500, the account stays', async () => {
      const { admin } = fakeSupabase()
      admin.rpc = async () => ({
        data: null,
        error: { message: 'permission denied', code: '42501' },
      })
      const { handle, log } = handlerFor(admin)
      const response = await handle(request())
      expect(response.status).toBe(500)
      expect(await json(response)).toEqual({ error: 'storage' })
      expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled()
      expect(log).toHaveBeenCalledWith('delete-account: storage step failed')
    })

    it('a file cannot be deleted: 500, the account stays so the rider can try again', async () => {
      const { admin, steps } = fakeSupabase()
      const from = admin.storage.from
      admin.storage.from = (bucket) =>
        bucket === 'ride-photos'
          ? { remove: async () => ({ error: { message: 'Object storage unavailable' } }) }
          : from(bucket)
      const { handle } = handlerFor(admin)

      const response = await handle(request())
      expect(response.status).toBe(500)
      expect(await json(response)).toEqual({ error: 'storage' })
      expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled()
      expect(steps).not.toContain(`delete user ${RIDER}`)
    })

    it('the account cannot be deleted: 500 (the files are already gone; trying again works)', async () => {
      const { admin, stored } = fakeSupabase()
      const deleteUser = admin.auth.admin.deleteUser
      admin.auth.admin.deleteUser = async () => ({
        error: { status: 500, message: 'Database error deleting user' },
      })
      const { handle } = handlerFor(admin)

      const response = await handle(request())
      expect(response.status).toBe(500)
      expect(await json(response)).toEqual({ error: 'auth' })
      expect(stored).toEqual(OTHER_FILES)

      admin.auth.admin.deleteUser = deleteUser
      expect((await handle(request())).status).toBe(200)
    })

    it('the account was deleted a moment ago from another phone: done', async () => {
      const { admin } = fakeSupabase()
      admin.auth.admin.deleteUser = async () => ({
        error: { status: 404, code: 'user_not_found', message: 'User not found' },
      })
      const { handle } = handlerFor(admin)
      expect((await handle(request())).status).toBe(200)
    })

    it('the final check fails after the account is gone: still done, and the log says so', async () => {
      const { admin } = fakeSupabase()
      const rpc = admin.rpc
      let lists = 0
      admin.rpc = (fn, args) =>
        ++lists === 1
          ? rpc(fn, args)
          : Promise.resolve({ data: null, error: { message: 'timeout' } })
      const { handle, log } = handlerFor(admin)

      const response = await handle(request())
      expect(response.status).toBe(200)
      expect(log).toHaveBeenCalledWith(
        'delete-account: files added during the deletion could not be deleted',
      )
    })

    it('anything unexpected: 500 without details', async () => {
      const { admin } = fakeSupabase()
      admin.rpc = () => Promise.reject(new Error(`socket hang up for ${RIDER}`))
      const { handle, log } = handlerFor(admin)
      const response = await handle(request())
      expect(response.status).toBe(500)
      expect(await json(response)).toEqual({ error: 'unexpected' })
      expect(log).toHaveBeenCalledWith('delete-account: unexpected error')
    })

    it('never logs or answers with the rider, the session or the file names', async () => {
      const failures: ((admin: AdminClient) => void)[] = [
        (admin) => {
          admin.rpc = () => Promise.reject(new Error(`socket hang up for ${RIDER}`))
        },
        (admin) => {
          admin.rpc = async () => ({ data: null, error: { message: `no access to ${RIDER}` } })
        },
        (admin) => {
          admin.auth.admin.deleteUser = async () => ({
            error: { status: 500, message: `cannot delete ${RIDER}` },
          })
        },
      ]
      for (const fail of failures) {
        const { admin } = fakeSupabase()
        fail(admin)
        const { handle, log } = handlerFor(admin)
        const response = await handle(request())
        const said = [JSON.stringify(log.mock.calls), await response.text()].join(' ')
        expect(said).not.toContain(RIDER)
        expect(said).not.toContain(TOKEN)
        expect(said).not.toContain('avatar-')
      }
    })
  })
})
