import { afterEach, describe, expect, it } from 'vitest'
import {
  forgetRideArea,
  RIDE_AREA_STORAGE_KEY,
  roundPosition,
  saveRideArea,
  savedRideArea,
} from './rideArea'

afterEach(() => localStorage.clear())

describe('where ride-outs near you look from (D68)', () => {
  it('rounds a position to 0.01°, about 1 km', () => {
    expect(roundPosition([24.10523, 56.94961])).toEqual({ lat: 56.95, lng: 24.11 })
    expect(roundPosition([21.004999, 56.505001])).toEqual({ lat: 56.51, lng: 21 })
    expect(roundPosition([-0.004, -33.866])).toEqual({ lat: -33.87, lng: -0 })
  })

  it('keeps only the rounded area, with the rider it belongs to', () => {
    expect(saveRideArea('u1', [24.10523, 56.94961])).toEqual({ lat: 56.95, lng: 24.11 })
    expect(JSON.parse(localStorage.getItem(RIDE_AREA_STORAGE_KEY)!)).toEqual({
      rider: 'u1',
      lat: 56.95,
      lng: 24.11,
    })
    expect(savedRideArea('u1')).toEqual({ lat: 56.95, lng: 24.11 })
    expect(savedRideArea('u2')).toBeNull()
  })

  it('ignores anything else in its place, and forgets', () => {
    localStorage.setItem(RIDE_AREA_STORAGE_KEY, '{"rider":"u1","lat":95,"lng":24}')
    expect(savedRideArea('u1')).toBeNull()
    localStorage.setItem(RIDE_AREA_STORAGE_KEY, 'not json')
    expect(savedRideArea('u1')).toBeNull()
    saveRideArea('u1', [24.1, 56.9])
    forgetRideArea()
    expect(localStorage.getItem(RIDE_AREA_STORAGE_KEY)).toBeNull()
  })
})
