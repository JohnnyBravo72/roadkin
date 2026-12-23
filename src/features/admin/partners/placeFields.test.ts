import { describe, expect, it } from 'vitest'
import { emptyHours, hoursForm, placeError, readHours } from './placeFields'

const RIGA = { lat: 56.949, lng: 24.105 }

describe('a partner place before saving (M9 task 1)', () => {
  it('reads opening hours: empty days are closed, 00:00 to close is midnight', () => {
    const form = emptyHours()
    form.mon = { opens: '09:00', closes: '18:00' }
    form.sat = { opens: '18:00', closes: '00:00' }
    expect(readHours(form)).toEqual({ mon: [['09:00', '18:00']], sat: [['18:00', '24:00']] })
    expect(readHours(emptyHours())).toBeNull()
    expect(hoursForm({ sat: [['18:00', '24:00']] }).sat).toEqual({
      opens: '18:00',
      closes: '00:00',
    })
  })

  it.each([
    ['only an opening time', { opens: '09:00', closes: '' }],
    ['closing before opening', { opens: '18:00', closes: '09:00' }],
  ])('refuses %s', (_, day) => {
    const form = emptyHours()
    form.tue = day
    expect(readHours(form)).toBe('invalid')
  })

  it.each([
    ['address', { address: '' }],
    ['point', { point: null }],
    ['outside', { point: { lat: 24.105, lng: 56.949 } }],
    ['hours', { hours: 'invalid' as const }],
  ])('says what is wrong: %s', (error, change) => {
    expect(
      placeError({ name: {}, address: 'Brīvības iela 1', point: RIGA, hours: null, ...change }),
    ).toBe(error)
  })

  it('accepts a place in Riga with hours', () => {
    expect(
      placeError({
        name: {},
        address: 'Brīvības iela 1',
        point: RIGA,
        hours: { mon: [['09:00', '18:00']] },
      }),
    ).toBeNull()
  })
})
