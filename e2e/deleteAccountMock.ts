import type { Page } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'

/**
 * The delete-account Edge Function, answered inside the test: nothing reaches the real one.
 * Records what the app sends and answers as the test says (by default: deleted). Use together
 * with mockSupabaseAuth (sign-in).
 */

export interface DeleteAccountRequest {
  authorization: string | null
  body: unknown
}

/** An HTTP answer, or 'offline' for a request that never arrives. */
export type DeleteAccountAnswer = { status: number; body?: unknown } | 'offline'

export interface DeleteAccountMock {
  requests: DeleteAccountRequest[]
  /** Answers for the next requests, in order; after them, "deleted". */
  answers: DeleteAccountAnswer[]
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
}

export async function mockDeleteAccountFunction(page: Page): Promise<DeleteAccountMock> {
  const mock: DeleteAccountMock = { requests: [], answers: [] }

  // Registered after mockSupabaseAuth, so it sees these requests first.
  await page.route(`${FAKE_SUPABASE_URL}/functions/v1/delete-account`, async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })

    let body: unknown
    try {
      body = request.postDataJSON()
    } catch {
      body = request.postData()
    }
    mock.requests.push({ authorization: request.headers()['authorization'] ?? null, body })

    const answer = mock.answers.shift() ?? { status: 200, body: { deleted: true } }
    if (answer === 'offline') return route.abort('internetdisconnected')
    return route.fulfill({
      status: answer.status,
      headers: CORS,
      contentType: 'application/json',
      body: JSON.stringify(answer.body ?? {}),
    })
  })

  return mock
}
