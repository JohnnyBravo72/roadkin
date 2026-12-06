import { afterEach, describe, expect, it } from 'vitest'
import { signInAddressFor } from '../auth/authRedirect'
import {
  clearPendingKinCode,
  firstKinRedirect,
  pendingKinCode,
  PENDING_KIN_STORAGE_KEY,
  resetKinRedirects,
  takeKinLinkFromAddress,
} from './pendingKin'

afterEach(() => {
  sessionStorage.clear()
  resetKinRedirects()
  window.history.replaceState(null, '', '/')
})

describe('an opened invite link', () => {
  it('is kept for this tab and removed from the address', () => {
    window.history.replaceState(null, '', '/roadkin/?from=chat#kin=k7qm-4xpa')
    expect(takeKinLinkFromAddress()).toBe(true)
    expect(pendingKinCode()).toBe('K7QM4XPA')
    expect(sessionStorage.getItem(PENDING_KIN_STORAGE_KEY)).toBe('K7QM4XPA')
    expect(window.location.pathname + window.location.search + window.location.hash).toBe(
      '/roadkin/?from=chat',
    )
  })

  it('leaves other addresses alone', () => {
    window.history.replaceState(null, '', '/roadkin/garage#section')
    expect(takeKinLinkFromAddress()).toBe(false)
    expect(pendingKinCode()).toBeNull()
    expect(window.location.hash).toBe('#section')
  })

  it('is not mistaken for a failed Google return', () => {
    expect(signInAddressFor('https://x.test/roadkin/#kin=K7QM4XPA', '/roadkin/')).toBeNull()
  })

  it('is forgotten once answered', () => {
    window.history.replaceState(null, '', '/#kin=K7QM4XPA')
    takeKinLinkFromAddress()
    clearPendingKinCode()
    expect(pendingKinCode()).toBeNull()
  })

  it('sends the rider to Home › Friends once per code and sign-in state', () => {
    expect(firstKinRedirect('K7QM4XPA:signedOut')).toBe(true)
    expect(firstKinRedirect('K7QM4XPA:signedOut')).toBe(false)
    expect(firstKinRedirect('K7QM4XPA:signedIn')).toBe(true)
    expect(firstKinRedirect('K7QM4XPA:signedIn')).toBe(false)
  })
})
