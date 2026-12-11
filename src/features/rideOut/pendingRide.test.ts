import { afterEach, describe, expect, it } from 'vitest'
import {
  clearPendingRideId,
  pendingRideId,
  PENDING_RIDE_STORAGE_KEY,
  rideIdFrom,
  rideLink,
  takeRideLinkFromAddress,
} from './pendingRide'

const ID = '0f8e2c4a-6b1d-4e3f-9a7c-5d2b8e1f4a6c'

afterEach(() => {
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})

const address = () => window.location.pathname + window.location.search + window.location.hash

describe('a shared ride-out link', () => {
  it("points at the app's root with the ride's id", () => {
    expect(rideLink(ID, 'https://johnnybravo72.github.io/roadkin/')).toBe(
      `https://johnnybravo72.github.io/roadkin/?ride=${ID}`,
    )
  })

  it("opens the ride's page, and is kept for this tab until the rider is signed in", () => {
    window.history.replaceState(null, '', `/roadkin/?ride=${ID.toUpperCase()}&from=chat#top`)
    expect(takeRideLinkFromAddress('/roadkin/')).toBe(true)
    expect(address()).toBe(`/roadkin/ride/${ID}?from=chat#top`)
    expect(pendingRideId()).toBe(ID)
    expect(sessionStorage.getItem(PENDING_RIDE_STORAGE_KEY)).toBe(ID)
    clearPendingRideId()
    expect(pendingRideId()).toBeNull()
  })

  it('works with the local base path too', () => {
    window.history.replaceState(null, '', `/?ride=${ID}`)
    expect(takeRideLinkFromAddress('/')).toBe(true)
    expect(address()).toBe(`/ride/${ID}`)
  })

  it('drops an id that is not one, and keeps nothing', () => {
    window.history.replaceState(null, '', '/roadkin/?ride=1%3B%20drop&x=1')
    expect(takeRideLinkFromAddress('/roadkin/')).toBe(false)
    expect(address()).toBe('/roadkin/?x=1')
    expect(pendingRideId()).toBeNull()
  })

  it('leaves other addresses alone', () => {
    window.history.replaceState(null, '', '/roadkin/garage?tab=1')
    expect(takeRideLinkFromAddress('/roadkin/')).toBe(false)
    expect(address()).toBe('/roadkin/garage?tab=1')
  })

  it('takes only random UUIDs as ids', () => {
    expect(rideIdFrom(` ${ID.toUpperCase()} `)).toBe(ID)
    expect(rideIdFrom('42')).toBeNull()
    expect(rideIdFrom(null)).toBeNull()
  })
})
