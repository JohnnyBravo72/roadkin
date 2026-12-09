import { describe, expect, it } from 'vitest'
import { readBikeForm, wholeNumber, type BikeFormValues } from './bikeFields'

const FORM: BikeFormValues = {
  manufacturer: ' Honda ',
  model: 'Africa  Twin',
  type: 'adventure',
  cc: '1084',
  odometer: '12 480',
}

describe('the bike form', () => {
  it('tidies the names and reads the numbers', () => {
    expect(readBikeForm(FORM)).toEqual({
      ok: true,
      fields: { manufacturer: 'Honda', model: 'Africa Twin', type: 'adventure', cc: 1084 },
      odometerKm: 12480,
    })
  })

  it('leaves out what was left empty', () => {
    expect(readBikeForm({ ...FORM, manufacturer: '', type: null, cc: '', odometer: '' })).toEqual({
      ok: true,
      fields: { manufacturer: null, model: 'Africa Twin', type: null, cc: null },
      odometerKm: null,
    })
  })

  it.each([
    [{ model: '  ' }, 'model'],
    [{ model: 'x'.repeat(81) }, 'model'],
    [{ manufacturer: 'x'.repeat(41) }, 'manufacturer'],
    [{ cc: '48' }, 'cc'],
    [{ cc: '3001' }, 'cc'],
    [{ cc: '12a' }, 'cc'],
    [{ odometer: '2 000 001' }, 'odometer'],
    [{ odometer: '-5' }, 'odometer'],
  ])('refuses %o', (change, error) => {
    expect(readBikeForm({ ...FORM, ...change })).toEqual({ ok: false, error })
  })

  it('reads numbers with thousands separators', () => {
    expect(wholeNumber('12.480')).toBe(12480)
    expect(wholeNumber('12\u00a0480')).toBe(12480)
    expect(wholeNumber('')).toBeNull()
    expect(wholeNumber('1e5')).toBe('invalid')
  })
})
