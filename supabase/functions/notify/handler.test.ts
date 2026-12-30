import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { AppPush } from './appPush.ts'
import { createHandler, type AdminClient } from './handler.ts'
import type { PushRow } from './text.ts'
import { toBase64Url, type VapidKeys } from './webPush.ts'

const ID = '0f8e2c4a-6b1d-4e3f-9a7c-5d2b8e1f4a6c'
const raw = async (key: CryptoKey) =>
  toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', key)))

let vapid: VapidKeys
let phone: Pick<PushRow, 'p256dh' | 'auth'>
beforeAll(async () => {
  const curve = { name: 'ECDH', namedCurve: 'P-256' }
  const ours = await crypto.subtle.generateKey(curve, true, ['deriveBits'])
  const theirs = await crypto.subtle.generateKey(curve, true, ['deriveBits'])
  const { d } = await crypto.subtle.exportKey('jwk', ours.privateKey)
  vapid = { publicKey: await raw(ours.publicKey), privateKey: d!, subject: 'https://roadkin.test' }
  phone = {
    p256dh: await raw(theirs.publicKey),
    auth: toBase64Url(crypto.getRandomValues(new Uint8Array(16))),
  }
})

const row = (name: string): PushRow => ({
  ...phone,
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  language: 'en',
  kind: 'friend_request',
  display_name: 'Anna',
  rider_id: 'a1',
  ride_out_id: null,
  destination_name: null,
  group_id: null,
})

function setUp(
  rows: PushRow[] | null,
  statuses: Record<string, number | 'offline'> = {},
  app: AppPush | null = null,
) {
  const rpc = vi.fn(async (fn: string) => ({
    data: fn === 'push_result' ? null : rows,
    error: rows ? null : { message: 'no' },
  }))
  const send = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async (url) => {
    const status = statuses[url.split('/').at(-1)!] ?? 201
    if (status === 'offline') throw new TypeError('fetch failed')
    return new Response(null, { status })
  })
  const log = vi.fn()
  const handler = createHandler({
    admin: { rpc } as unknown as AdminClient,
    secret: 'shared',
    vapid,
    app,
    send,
    log,
  })
  const post = (body: unknown = { notification: ID }, secret = 'shared') =>
    handler(
      new Request('https://functions.test/notify', {
        method: 'POST',
        headers: { 'x-notify-secret': secret },
        body: JSON.stringify(body),
      }),
    )
  return { rpc, send, log, post, handler }
}

describe('notify', () => {
  it('sends the entry to every phone, encrypted, and notes that they got it', async () => {
    const { post, send, rpc } = setUp([row('one'), row('two')])
    const answer = await post()
    expect(answer.status).toBe(200)
    expect(await answer.json()).toEqual({ sent: 2, gone: 0, failed: 0 })
    expect(rpc).toHaveBeenCalledWith('push_job', { notification: ID })

    // The phones are written to at the same time, in no fixed order.
    const [url, init] = send.mock.calls.find(([address]) => address.endsWith('/one'))!
    expect(url).toBe('https://fcm.googleapis.com/fcm/send/one')
    expect(init).toMatchObject({ method: 'POST', redirect: 'manual' })
    expect(init.headers).toMatchObject({ 'content-encoding': 'aes128gcm', urgency: 'high' })
    expect(new TextDecoder().decode(init.body as Uint8Array)).not.toContain('Anna')
    expect(rpc).toHaveBeenCalledWith('push_result', { endpoint: url, gone: false })
  })

  it('forgets a browser that is gone, and one bad phone stops no other', async () => {
    const { post, rpc, log } = setUp([row('gone'), row('broken'), row('off'), row('fine')], {
      gone: 410,
      broken: 500,
      off: 'offline',
    })
    expect(await (await post()).json()).toEqual({ sent: 1, gone: 1, failed: 2 })
    expect(rpc).toHaveBeenCalledWith('push_result', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/gone',
      gone: true,
    })
    // The logs never say whose phone, where or what.
    expect(log.mock.calls.flat().join(' ')).not.toMatch(/Anna|fcm|0f8e2c4a/)
  })

  it("reaches RoadKin's own app too, sealed, and forgets one that is gone", async () => {
    const phones = ['one', 'gone', 'busy'].map((name) => ({
      ...row(name),
      endpoint: `fcm-app:${name}`,
      kind: 'sos_help',
    }))
    const app = vi.fn<AppPush>(async (token) =>
      token === 'gone' ? 'gone' : token === 'busy' ? 503 : 'sent',
    )
    const { post, rpc, send, log } = setUp([...phones, row('web')], {}, app)
    expect(await (await post()).json()).toEqual({ sent: 2, gone: 1, failed: 1 })
    expect(send).toHaveBeenCalledTimes(1)
    expect(new TextDecoder().decode(app.mock.calls[0][1])).not.toContain('Anna')
    expect(rpc).toHaveBeenCalledWith('push_result', { endpoint: 'fcm-app:gone', gone: true })
    expect(rpc).toHaveBeenCalledWith('push_reached', { notification: ID, phones: 2 })
    expect(log.mock.calls.flat()).toEqual(['notify: Firebase answered 503'])
  })

  it('without Firebase, browsers still get theirs', async () => {
    const { post } = setUp([{ ...row('one'), endpoint: 'fcm-app:one' }, row('web')])
    expect(await (await post()).json()).toEqual({ sent: 1, gone: 0, failed: 1 })
  })

  it('answers only the database: no secret, no work', async () => {
    const { post, rpc, handler } = setUp([row('one')])
    expect((await post(undefined, '')).status).toBe(401)
    expect((await post(undefined, 'sharee')).status).toBe(401)
    expect((await handler(new Request('https://functions.test/notify'))).status).toBe(405)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('sends one summary when riding mode has ended', async () => {
    const { rpc, send, post } = setUp([{ ...row('one'), held_other: 3 } as PushRow])
    expect(await (await post({ summary: ID })).json()).toEqual({ sent: 1, gone: 0, failed: 0 })
    expect(rpc).toHaveBeenCalledWith('push_summary_job', { session: ID })
    expect(rpc).not.toHaveBeenCalledWith('push_job', expect.anything())
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('sends new chat messages to the phones the database names', async () => {
    const chat = { ...row('one'), conversation_id: 'c1', title: 'Vidzemes vilki' }
    const { rpc, send, post } = setUp([chat as unknown as PushRow])
    expect(await (await post({ chat: ID })).json()).toEqual({ sent: 1, gone: 0, failed: 0 })
    expect(rpc).toHaveBeenCalledWith('push_chat_job', { batch: ID })
    expect(rpc).not.toHaveBeenCalledWith('push_job', expect.anything())
    expect(send).toHaveBeenCalledTimes(1)
  })

  it("tells the database how many of a friend's phones an SOS reached, and only for an SOS", async () => {
    const sos = (name: string) => ({ ...row(name), kind: 'sos_help', sos_id: 's1' })
    const { rpc, post } = setUp([sos('one'), sos('gone')], { gone: 410 })
    expect(await (await post()).json()).toEqual({ sent: 1, gone: 1, failed: 0 })
    expect(rpc).toHaveBeenCalledWith('push_reached', { notification: ID, phones: 1 })

    const other = setUp([row('one')])
    await other.post()
    expect(other.rpc).not.toHaveBeenCalledWith('push_reached', expect.anything())
  })

  it('refuses a body without an id, and says when the database fails', async () => {
    expect((await setUp([]).post({ notification: 'all' })).status).toBe(400)
    expect((await setUp([]).post({ chat: 7 })).status).toBe(400)
    expect((await setUp(null).post()).status).toBe(500)
  })
})
