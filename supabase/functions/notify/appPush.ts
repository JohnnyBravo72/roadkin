/**
 * To RoadKin's own app on a phone (N6, docs/NATIVE_APP_PLAN.md): the message, already encrypted for
 * that phone (webPush.ts), carried by Firebase Cloud Messaging's HTTP v1 API. Google sees which
 * phone and when, never what it says.
 *
 * No Deno or Supabase imports: unit tests run it in Node.
 */
import { toBase64Url } from './webPush.ts'

/** What an app's address starts with in push_subscriptions (*_app_push.sql); then Google's token. */
export const APP_ADDRESS = 'fcm-app:'

/** From the service account's key file: may only send messages. */
export interface ServiceAccount {
  project_id: string
  client_email: string
  private_key: string
}

export type Send = (url: string, init: RequestInit) => Promise<Response>
export type AppPush = (
  token: string,
  body: Uint8Array,
  ttlS: number,
) => Promise<'sent' | 'gone' | number>

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const encoder = new TextEncoder()

/** The key file's text, or null when it isn't one: the app's phones then just can't be reached. */
export function serviceAccount(json: string | undefined): ServiceAccount | null {
  try {
    const { project_id, client_email, private_key } = JSON.parse(json ?? '') as ServiceAccount
    return project_id && client_email && private_key
      ? { project_id, client_email, private_key }
      : null
  } catch {
    return null
  }
}

async function signedRequest(account: ServiceAccount, now: number): Promise<string> {
  const part = (value: object) => toBase64Url(encoder.encode(JSON.stringify(value)))
  const at = Math.floor(now / 1000)
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
    iss: account.client_email,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: at,
    exp: at + 3600,
  })}`
  const pem = account.private_key.replace(/-----[^-]+-----/g, '').replace(/\s/g, '')
  const key = await crypto.subtle.importKey(
    'pkcs8',
    Uint8Array.from(atob(pem), (char) => char.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(unsigned))
  return `${unsigned}.${toBase64Url(new Uint8Array(signature))}`
}

export function createAppPush(account: ServiceAccount, send: Send, clock = Date.now): AppPush {
  let pass: { value: string; until: number } | null = null
  let asking: Promise<string> | null = null

  /** Google's pass for an hour, asked for once however many phones there are. */
  async function askForPass(): Promise<string> {
    const response = await send(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: await signedRequest(account, clock()),
      }).toString(),
    })
    const answer = (await response.json()) as { access_token?: string; expires_in?: number }
    if (!response.ok || !answer.access_token) throw new Error('no pass')
    pass = {
      value: answer.access_token,
      until: clock() + ((answer.expires_in ?? 3600) - 300) * 1000,
    }
    return pass.value
  }
  const currentPass = async () => {
    if (pass && pass.until > clock()) return pass.value
    asking ??= askForPass().finally(() => (asking = null))
    return asking
  }

  return async (token, body, ttlS) => {
    const response = await send(
      `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${await currentPass()}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token,
            // Only data: the app opens the message itself and shows it.
            data: { m: toBase64Url(body) },
            android: { priority: 'HIGH', ttl: `${ttlS}s` },
          },
        }),
      },
    )
    if (response.ok) {
      await response.body?.cancel()
      return 'sent'
    }
    if (response.status === 401) pass = null
    // Only Google's own word that the app is gone: a wrong project answers 404 too.
    const why = await response.text()
    return response.status === 404 && why.includes('"UNREGISTERED"') ? 'gone' : response.status
  }
}
