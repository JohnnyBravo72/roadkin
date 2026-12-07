import { afterEach, describe, expect, it } from 'vitest'
import { signInAddressFor } from '../auth/authRedirect'
import {
  clearPendingKinCode,
  clearPendingRiderToken,
  firstKinRedirect,
  keepKinLink,
  pendingKinCode,
  pendingRiderToken,
  PENDING_KIN_STORAGE_KEY,
  PENDING_RIDER_STORAGE_KEY,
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

describe("an opened rider's link", () => {
  it('is kept for this tab and removed from the address', () => {
    window.history.replaceState(null, '', '/roadkin/?from=chat#rider=k7qm4xpah4rv9nqt')
    expect(takeKinLinkFromAddress()).toBe(true)
    expect(pendingRiderToken()).toBe('K7QM4XPAH4RV9NQT')
    expect(sessionStorage.getItem(PENDING_RIDER_STORAGE_KEY)).toBe('K7QM4XPAH4RV9NQT')
    expect(window.location.pathname + window.location.search + window.location.hash).toBe(
      '/roadkin/?from=chat',
    )
    clearPendingRiderToken()
    expect(pendingRiderToken()).toBeNull()
  })

  it('is not mistaken for a failed Google return', () => {
    expect(signInAddressFor('https://x.test/roadkin/#rider=K7QM4XPAH4RV9NQT', '/roadkin/')).toBe(
      null,
    )
  })

  it('and an invite: the newer one wins', () => {
    keepKinLink('#kin=K7QM4XPA')
    keepKinLink('#rider=K7QM4XPAH4RV9NQT')
    expect([pendingKinCode(), pendingRiderToken()]).toEqual([null, 'K7QM4XPAH4RV9NQT'])
    keepKinLink('#kin=K7QM4XPA')
    expect([pendingKinCode(), pendingRiderToken()]).toEqual(['K7QM4XPA', null])
  })
})
