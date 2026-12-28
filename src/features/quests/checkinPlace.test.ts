import { describe, expect, it } from 'vitest'
import { bestRecent } from '../map/usePositionWatch'
import { placeAt } from './checkinPlace'

const stop = { lat: 57, lng: 24, radiusM: 50 }
/** A reading this many metres north of the stop. */
const north = (metres: number, accuracy: number) => ({
  lat: 57 + metres / 111_195,
  lng: 24,
  accuracy,
})

describe('where the rider stands at a stop (D92)', () => {
  it('is settling without a reading, and while it is worse than 100 m', () => {
    expect(placeAt(null, stop)).toEqual({ at: 'settling', accuracy: null })
    expect(placeAt(north(0, 100.5), stop)).toEqual({ at: 'settling', accuracy: 101 })
    expect(placeAt(north(0, 100), stop)).toMatchObject({ at: 'here' })
  })

  it("counts the reading's error for the rider, up to 50 m", () => {
    expect(placeAt(north(34, 12), stop)).toEqual({ at: 'here', distance: 34, accuracy: 12 })
    expect(placeAt(north(62, 12), stop)).toMatchObject({ at: 'here' })
    expect(placeAt(north(63, 12), stop)).toEqual({ at: 'away', distance: 63, accuracy: 12 })
    expect(placeAt(north(100, 90), stop)).toMatchObject({ at: 'here' })
    expect(placeAt(north(101, 90), stop)).toMatchObject({ at: 'away' })
  })
})

describe('the best recent reading', () => {
  const at = (ms: number, accuracy: number) => ({ lat: 57, lng: 24, accuracy, at: ms })

  it('is the most accurate of the last 10 seconds, the newer of two alike', () => {
    expect(bestRecent([])).toBeNull()
    expect(bestRecent([at(0, 8), at(4000, 60)])).toMatchObject({ at: 0 })
    expect(bestRecent([at(0, 8), at(4000, 8)])).toMatchObject({ at: 4000 })
    expect(bestRecent([at(0, 8), at(11_000, 60)])).toMatchObject({ at: 11_000 })
  })

  it('leaves out where the rider was before they moved', () => {
    const before = { ...north(200, 8), at: 0 }
    expect(bestRecent([before, { ...north(100, 12), at: 4000 }])).toMatchObject({ at: 4000 })
    expect(bestRecent([before, { ...north(100, 95), at: 4000 }])).toMatchObject({ at: 0 })
  })
})
