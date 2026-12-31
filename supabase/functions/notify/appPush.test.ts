import { beforeAll, describe, expect, it, vi } from 'vitest'
import { createAppPush, serviceAccount, type ServiceAccount } from './appPush.ts'

let account: ServiceAccount
let publicKey: CryptoKey
beforeAll(async () => {
  const keys = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )
  publicKey = keys.publicKey
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keys.privateKey))
  const base64 = btoa(String.fromCharCode(...der)).replace(/(.{64})/g, '$1\n')
  account = {
    project_id: 'made-up',
    client_email: 'sender@made-up.test',
    private_key: `-----BEGIN PRIVATE KEY-----\n${base64}\n-----END PRIVATE KEY-----\n`,
  }
})

const body = new Uint8Array([251, 255, 1])
const fromPart = (part: string) =>
  Uint8Array.from(atob(part.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

function google(answers: Response[]) {
  return vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async (url) =>
    url.includes('oauth2')
      ? Response.json({ access_token: 'pass', expires_in: 3600 })
      : (answers.shift() ?? Response.json({})),
  )
}

describe('createAppPush', () => {
  it('signs in once for all phones, and sends each only the sealed message', async () => {
    const send = google([])
    const push = createAppPush(account, send)
    expect(await Promise.all([push('one', body, 60), push('two', body, 60)])).toEqual([
      'sent',
      'sent',
    ])
    const signIns = send.mock.calls.filter(([url]) => url.includes('oauth2'))
    expect(signIns).toHaveLength(1)

    const assertion = new URLSearchParams(signIns[0][1].body as string).get('assertion')!
    const [head, claims, signature] = assertion.split('.')
    expect(JSON.parse(new TextDecoder().decode(fromPart(claims)))).toMatchObject({
      iss: 'sender@made-up.test',
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
    })
    expect(
      await crypto.subtle.verify(
        'RSASSA-PKCS1-v1_5',
        publicKey,
        fromPart(signature),
        new TextEncoder().encode(`${head}.${claims}`),
      ),
    ).toBe(true)

    const [url, init] = send.mock.calls.find(([to]) => to.includes('messages:send'))!
    expect(url).toBe('https://fcm.googleapis.com/v1/projects/made-up/messages:send')
    expect(init.headers).toMatchObject({ authorization: 'Bearer pass' })
    expect(JSON.parse(init.body as string)).toEqual({
      message: { token: 'one', data: { m: '-_8B' }, android: { priority: 'HIGH', ttl: '60s' } },
    })
  })

  it('takes a phone for gone only when Google says the app is', async () => {
    const gone = Response.json(
      { error: { details: [{ errorCode: 'UNREGISTERED' }] } },
      { status: 404 },
    )
    const wrongProject = Response.json({ error: { status: 'NOT_FOUND' } }, { status: 404 })
    const push = createAppPush(account, google([gone, wrongProject]))
    expect(await push('one', body, 60)).toBe('gone')
    expect(await push('one', body, 60)).toBe(404)
  })

  it('signs in again once the pass has run out or was refused', async () => {
    let now = 0
    const send = google([Response.json({}), Response.json({}), new Response('', { status: 401 })])
    const push = createAppPush(account, send, () => now)
    const signIns = () => send.mock.calls.filter(([url]) => url.includes('oauth2')).length
    await push('one', body, 60)
    now = 3_400_000
    await push('one', body, 60)
    expect(signIns()).toBe(2)
    expect(await push('one', body, 60)).toBe(401)
    await push('one', body, 60)
    expect(signIns()).toBe(3)
  })
})

it('reads the key file, and nothing else', () => {
  expect(serviceAccount(JSON.stringify({ ...account, type: 'service_account' }))).toEqual(account)
  for (const wrong of [undefined, '', 'x', '{}', JSON.stringify({ project_id: 'only' })])
    expect(serviceAccount(wrong)).toBeNull()
})
