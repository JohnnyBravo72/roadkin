import { afterEach, describe, expect, it } from 'vitest'
import { googleReturnFrom, signInAddressFor, takeAuthRedirectError } from './authRedirect'

// What Supabase Auth sends back when Back reaches Google's page again after signing in.
const REUSED =
  'error=invalid_request&error_code=bad_oauth_state&error_description=OAuth+state+not+found+or+expired'
const APP = 'https://johnnybravo72.github.io/roadkin/'

const from = (address: string) => googleReturnFrom(new URL(address))

describe('googleReturnFrom', () => {
  it('finds the Supabase error in the query, after the #, or in both', () => {
    expect(from(`${APP}?${REUSED}`)).toBe('expired')
    expect(from(`${APP}#${REUSED}&sb=`)).toBe('expired')
    expect(from(`${APP}?${REUSED}#${REUSED}&sb=`)).toBe('expired')
  })

  it('an expired or already used attempt is "expired"; anything else "failed"', () => {
    for (const code of ['flow_state_expired', 'flow_state_already_used', 'flow_state_not_found']) {
      expect(from(`${APP}sign-in?error=invalid_request&error_code=${code}`)).toBe('expired')
    }
    expect(from(`${APP}sign-in?error=access_denied&error_description=The+user+cancelled`)).toBe(
      'failed',
    )
    expect(from(`${APP}sign-in?error_code=unexpected_failure`)).toBe('failed')
  })

  it('ignores addresses without an error, including the one-time code from Google', () => {
    expect(from(APP)).toBeNull()
    expect(from(`${APP}sign-in?code=abc123`)).toBeNull()
    expect(from(`${APP}quest#top`)).toBeNull()
  })
})

describe('signInAddressFor', () => {
  it('turns any error address into Sign in with the app marker, under the base path', () => {
    expect(signInAddressFor(`${APP}?${REUSED}#${REUSED}&sb=`, '/roadkin/')).toBe(
      '/roadkin/sign-in?google=expired',
    )
    expect(signInAddressFor(`${APP}sign-in?error=access_denied`, '/roadkin/')).toBe(
      '/roadkin/sign-in?google=failed',
    )
    expect(signInAddressFor('http://localhost:5173/?error=server_error', '/')).toBe(
      '/sign-in?google=failed',
    )
  })

  it('leaves other addresses alone', () => {
    expect(signInAddressFor(`${APP}sign-in?code=abc123`, '/roadkin/')).toBeNull()
  })
})

describe('takeAuthRedirectError', () => {
  afterEach(() => window.history.replaceState(null, '', '/'))

  it('rewrites the address before anything reads it; no Supabase parameter stays', () => {
    window.history.replaceState(null, '', `/?${REUSED}#${REUSED}&sb=`)
    takeAuthRedirectError()
    expect(window.location.pathname).toBe('/sign-in')
    expect(window.location.search).toBe('?google=expired')
    expect(window.location.hash).toBe('')
  })

  it('does nothing on an ordinary address', () => {
    window.history.replaceState(null, '', '/sign-in?code=abc123')
    takeAuthRedirectError()
    expect(window.location.pathname + window.location.search).toBe('/sign-in?code=abc123')
  })
})
