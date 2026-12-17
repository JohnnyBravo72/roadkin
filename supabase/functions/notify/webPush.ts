/**
 * Web Push with the platform's own crypto (RK-206): the message encrypted for one browser
 * (RFC 8291, aes128gcm of RFC 8188) and the sender's proof of who it is (VAPID, RFC 8292). The
 * push service (Google, Mozilla, Apple, Microsoft) carries the message but can't read it.
 *
 * No Deno or Supabase imports: unit tests run it in Node against the example in RFC 8291.
 */

export interface PushTarget {
  endpoint: string
  /** The browser's public key and shared secret, base64url, as PushSubscription gives them. */
  p256dh: string
  auth: string
}

export interface VapidKeys {
  /** Base64url: the public key as 65 raw bytes, the private one as 32. */
  publicKey: string
  privateKey: string
  /** Who to write to about these messages: a mailto: or https: address. */
  subject: string
}

type Bytes = Uint8Array<ArrayBuffer>

const encoder = new TextEncoder()
const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const
/** One record holds the whole message: push services take up to 4096 bytes. */
const RECORD_SIZE = 4096
/** The header (86 bytes), the padding mark and the tag leave this much for the text. */
export const MAX_MESSAGE_BYTES = RECORD_SIZE - 86 - 1 - 16

export function fromBase64Url(text: string): Bytes {
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

export function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

function join(...parts: Uint8Array[]): Bytes {
  const all = new Uint8Array(parts.reduce((length, part) => length + part.length, 0))
  let at = 0
  for (const part of parts) {
    all.set(part, at)
    at += part.length
  }
  return all
}

/** A P-256 key pair from its raw halves, as a JSON Web Key. */
function keyPairJwk(publicKey: string, privateKey: string): JsonWebKey {
  const point = fromBase64Url(publicKey)
  if (point.length !== 65 || point[0] !== 4) throw new Error('not an uncompressed P-256 key')
  return {
    kty: 'EC',
    crv: 'P-256',
    x: toBase64Url(point.slice(1, 33)),
    y: toBase64Url(point.slice(33)),
    d: privateKey,
  }
}

async function hkdf(salt: Bytes, secret: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8),
  )
}

/** What makes each message unique. Random, except in the test with the RFC's example. */
export interface MessageSecrets {
  salt: Bytes
  senderKeys: CryptoKeyPair
}

async function freshSecrets(): Promise<MessageSecrets> {
  return {
    salt: crypto.getRandomValues(new Uint8Array(16)),
    senderKeys: await crypto.subtle.generateKey(CURVE, true, ['deriveBits']),
  }
}

/** The encrypted request body for one browser. */
export async function encryptMessage(
  message: string,
  target: Pick<PushTarget, 'p256dh' | 'auth'>,
  secrets?: MessageSecrets,
): Promise<Bytes> {
  const text = encoder.encode(message)
  if (text.length > MAX_MESSAGE_BYTES) throw new Error('message too long')
  const { salt, senderKeys } = secrets ?? (await freshSecrets())

  const receiverPublic = fromBase64Url(target.p256dh)
  const senderPublic = new Uint8Array(await crypto.subtle.exportKey('raw', senderKeys.publicKey))
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'ECDH',
        public: await crypto.subtle.importKey('raw', receiverPublic, CURVE, false, []),
      },
      senderKeys.privateKey,
      256,
    ),
  )

  const secret = await hkdf(
    fromBase64Url(target.auth),
    shared,
    join(encoder.encode('WebPush: info\0'), receiverPublic, senderPublic),
    32,
  )
  const key = await hkdf(salt, secret, join(encoder.encode('Content-Encoding: aes128gcm\0')), 16)
  const nonce = await hkdf(salt, secret, join(encoder.encode('Content-Encoding: nonce\0')), 12)

  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']),
    // 2 marks the last (here the only) record.
    join(text, new Uint8Array([2])),
  )

  const header = new Uint8Array(21)
  header.set(salt)
  new DataView(header.buffer).setUint32(16, RECORD_SIZE)
  header[20] = senderPublic.length
  return join(header, senderPublic, new Uint8Array(sealed))
}

/** The Authorization header for one push service, valid for 12 hours (at most 24 allowed). */
export async function vapidHeader(
  endpoint: string,
  keys: VapidKeys,
  now = Date.now(),
): Promise<string> {
  const part = (value: object) => toBase64Url(encoder.encode(JSON.stringify(value)))
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now / 1000) + 12 * 3600,
    sub: keys.subject,
  })}`
  const key = await crypto.subtle.importKey(
    'jwk',
    keyPairJwk(keys.publicKey, keys.privateKey),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    encoder.encode(unsigned),
  )
  return `vapid t=${unsigned}.${toBase64Url(new Uint8Array(signature))}, k=${keys.publicKey}`
}
