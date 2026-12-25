import { describe, expect, it, vi } from 'vitest'
import { createHandler, type Opened, type Services } from './handler.ts'

const REPORT = '0f8e2c4a-6b1d-4e3f-9a7c-5d2b8e1f4a6c'
const FILE = '00000000-0000-4000-8000-0000000000a1/slot.webp'
const APP = 'https://johnnybravo72.github.io'

function setUp(
  opened: Opened = { ok: true, path: FILE },
  signed: string | null = 'https://x/s?t=1',
) {
  const open = vi.fn<Services['open']>(async () => opened)
  const sign = vi.fn<Services['sign']>(async () => signed)
  const log = vi.fn()
  const handler = createHandler({ services: { open, sign }, allowedOrigins: [APP], log })
  const post = (
    body: unknown = { report: REPORT },
    { token = 'session', origin = APP }: { token?: string | null; origin?: string | null } = {},
  ) =>
    handler(
      new Request('https://functions.test/reported-photo', {
        method: 'POST',
        headers: {
          ...(token === null ? {} : { authorization: `Bearer ${token}` }),
          ...(origin === null ? {} : { origin }),
        },
        body: JSON.stringify(body),
      }),
    )
  return { open, sign, log, handler, post }
}

describe('reported-photo', () => {
  it('gives a moderator a link valid for 60 seconds, which nobody keeps', async () => {
    const { open, sign, post } = setUp()
    const response = await post()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ url: 'https://x/s?t=1', expires_in: 60 })
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('access-control-allow-origin')).toBe(APP)
    // The database decides with the moderator's own session, and names the file.
    expect(open).toHaveBeenCalledWith('session', { kind: 'report', id: REPORT })
    expect(sign).toHaveBeenCalledWith({ kind: 'report', id: REPORT }, FILE, 60)
  })

  it("opens a flagged check-in's photo the same way (M10 task 5)", async () => {
    const { open, sign, post } = setUp()
    const response = await post({ checkin: REPORT })
    expect(response.status).toBe(200)
    expect(open).toHaveBeenCalledWith('session', { kind: 'checkin', id: REPORT })
    expect(sign).toHaveBeenCalledWith({ kind: 'checkin', id: REPORT }, FILE, 60)
    // One of them, never both.
    expect((await post({ report: REPORT, checkin: REPORT })).status).toBe(400)
  })

  it('refuses a call without a session before asking anything', async () => {
    const { open, sign, post } = setUp()
    const response = await post(undefined, { token: null })
    expect(response.status).toBe(401)
    expect(open).not.toHaveBeenCalled()
    expect(sign).not.toHaveBeenCalled()
  })

  it("passes on the database's answer: no session, not a moderator with the code, or nothing held", async () => {
    for (const [opened, status, error] of [
      [{ ok: false, refused: 'unauthorized' }, 401, 'unauthorized'],
      [{ ok: false, refused: 'forbidden' }, 403, 'forbidden'],
      [{ ok: false, refused: 'failed' }, 500, 'failed'],
      [{ ok: true, path: null }, 404, 'none'],
    ] as const) {
      const { sign, post } = setUp(opened)
      const response = await post()
      expect(response.status).toBe(status)
      expect(await response.json()).toEqual({ error })
      expect(sign).not.toHaveBeenCalled()
    }
  })

  it('never takes a file from the request, only a report', async () => {
    const { open, post } = setUp()
    for (const body of [{}, { report: 'x' }, { path: FILE }, null]) {
      expect((await post(body)).status).toBe(400)
    }
    await post({ report: REPORT, path: 'someone/else.webp' })
    expect(open).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledWith('session', { kind: 'report', id: REPORT })
  })

  it("answers the app's own pages only, and its preflight", async () => {
    const { open, post, handler } = setUp()
    expect((await post(undefined, { origin: 'https://elsewhere.example' })).status).toBe(403)
    expect(open).not.toHaveBeenCalled()
    const preflight = await handler(
      new Request('https://functions.test/reported-photo', {
        method: 'OPTIONS',
        headers: { origin: APP },
      }),
    )
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-methods')).toBe('POST, OPTIONS')
    const get = await handler(new Request('https://functions.test/reported-photo'))
    expect(get.status).toBe(405)
  })

  it('says when no link could be made', async () => {
    const { post } = setUp({ ok: true, path: FILE }, null)
    const response = await post()
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'storage' })
  })

  it('logs what happened, never who, which report or which file', async () => {
    for (const [opened, signed] of [
      [{ ok: true, path: FILE }, 'https://x/s?t=1'],
      [{ ok: true, path: FILE }, null],
      [{ ok: false, refused: 'failed' }, null],
    ] as const) {
      const { log, post } = setUp(opened, signed)
      await post()
      const logged = log.mock.calls.map(([message]) => message as string).join('\n')
      expect(logged).toMatch(/^reported-photo: /)
      expect(logged).not.toContain(REPORT)
      expect(logged).not.toContain(FILE)
      expect(logged).not.toContain('session')
    }
  })
})
