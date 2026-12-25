import { describe, expect, it } from 'vitest'
import { limitedState, rigaToday } from './badgeState'

describe("a limited edition's days", () => {
  const midsummer = { startsOn: '2027-06-20', endsOn: '2027-06-27' }

  it('are to come, open (both days included), or over', () => {
    expect(limitedState(midsummer, '2027-06-19')).toBe('soon')
    expect(limitedState(midsummer, '2027-06-20')).toBe('open')
    expect(limitedState(midsummer, '2027-06-27')).toBe('open')
    expect(limitedState(midsummer, '2027-06-28')).toBe('over')
    expect(limitedState({ startsOn: null, endsOn: null }, '2027-06-28')).toBeNull()
  })

  it("are Riga's: late evening in UTC is already the next day there", () => {
    expect(rigaToday(new Date('2027-06-27T21:30:00Z'))).toBe('2027-06-28')
    expect(rigaToday(new Date('2027-06-27T20:30:00Z'))).toBe('2027-06-27')
  })
})
