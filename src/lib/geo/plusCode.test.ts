import { describe, expect, it } from 'vitest'
import { plusCode } from './plusCode'

describe('plusCode', () => {
  // From the project's own test data (test_data/encoding.csv) and its documentation.
  it.each([
    [47.36559, 8.524997, '8FVC9G8F+6X'],
    [20.3700625, 2.7821875, '7FG49QCJ+2V'],
    [47.0000625, 8.0000625, '8FVC2222+22'],
    [-41.2730625, 174.7859375, '4VCPPQGP+Q9'],
    [37.539669125, -122.375069724, '849VGJQF+VX'],
  ])('%f, %f is %s', (lat, lng, code) => {
    expect(plusCode(lat, lng)).toBe(code)
  })

  it('goes round at 180° and stays on the map at the poles', () => {
    expect(plusCode(0.5, 180)).toBe(plusCode(0.5, -180))
    expect(plusCode(90, 1)).toMatch(/^CFX3/)
    expect(plusCode(-90, 1)).toMatch(/^2FX2|^2F/)
  })
})
