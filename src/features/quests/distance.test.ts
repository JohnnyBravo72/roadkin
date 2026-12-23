import { describe, expect, it } from 'vitest'
import { kmBetween, roundedKm } from './distance'

describe('distance from you (M9 task 4)', () => {
  it('measures Riga to Sigulda as about 50 km', () => {
    expect(kmBetween([24.105, 56.949], [24.86, 57.154])).toBeCloseTo(50, -1)
  })

  it('says under 1 km as 0, and whole km otherwise', () => {
    expect(roundedKm(0.4)).toBe(0)
    expect(roundedKm(14.4)).toBe(14)
    expect(roundedKm(14.6)).toBe(15)
  })
})
