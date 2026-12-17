import { describe, expect, it } from 'vitest'
import {
  encryptMessage,
  fromBase64Url,
  MAX_MESSAGE_BYTES,
  toBase64Url,
  vapidHeader,
} from './webPush.ts'

/** The example in RFC 8291, section 5 and appendix A. Published test keys, used nowhere else. */
const RFC = {
  message: 'When I grow up, I want to be a watermelon',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  senderPublic:
    'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  senderPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  target: {
    p256dh:
      'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  },
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
}

const jwk = (publicKey: string, privateKey?: string): JsonWebKey => {
  const point = fromBase64Url(publicKey)
  return {
    kty: 'EC',
    crv: 'P-256',
    x: toBase64Url(point.slice(1, 33)),
    y: toBase64Url(point.slice(33)),
    ...(privateKey ? { d: privateKey } : {}),
  }
}

async function rfcSenderKeys(): Promise<CryptoKeyPair> {
  const curve = { name: 'ECDH', namedCurve: 'P-256' }
  return {
    publicKey: await crypto.subtle.importKey('jwk', jwk(RFC.senderPublic), curve, true, []),
    privateKey: await crypto.subtle.importKey(
      'jwk',
      jwk(RFC.senderPublic, RFC.senderPrivate),
      curve,
      true,
      ['deriveBits'],
    ),
  }
}

describe('the encrypted message', () => {
  it('is the one in RFC 8291 for its keys and salt', async () => {
    const body = await encryptMessage(RFC.message, RFC.target, {
      salt: fromBase64Url(RFC.salt),
      senderKeys: await rfcSenderKeys(),
    })
    expect(toBase64Url(body)).toBe(RFC.body)
  })

  it('differs every time, also for the same text', async () => {
    const [one, two] = await Promise.all([
      encryptMessage('Hi', RFC.target),
      encryptMessage('Hi', RFC.target),
    ])
    expect(toBase64Url(one)).not.toBe(toBase64Url(two))
  })

  it('fits in one record, and refuses a text that does not', async () => {
    expect(await encryptMessage('x'.repeat(MAX_MESSAGE_BYTES), RFC.target)).toHaveLength(4096)
    await expect(encryptMessage('x'.repeat(MAX_MESSAGE_BYTES + 1), RFC.target)).rejects.toThrow()
  })
})

describe('the proof of who sends it', () => {
  it('is signed with our key, for that push service only, and runs out', async () => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])
    const publicKey = toBase64Url(
      new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)),
    )
    const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey)
    const now = Date.parse('2026-12-17T18:00:00Z')
    const header = await vapidHeader(
      'https://push.example.test/send/abc',
      { publicKey, privateKey: d!, subject: 'https://roadkin.test' },
      now,
    )

    const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!
    expect(key).toBe(publicKey)
    const [head, claims, signature] = token.split('.')
    const read = (part: string) =>
      JSON.parse(new TextDecoder().decode(fromBase64Url(part))) as Record<string, unknown>
    expect(read(head)).toEqual({ typ: 'JWT', alg: 'ES256' })
    expect(read(claims)).toEqual({
      aud: 'https://push.example.test',
      exp: now / 1000 + 12 * 3600,
      sub: 'https://roadkin.test',
    })
    expect(
      await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        pair.publicKey,
        fromBase64Url(signature),
        new TextEncoder().encode(`${head}.${claims}`),
      ),
    ).toBe(true)
  })
})
