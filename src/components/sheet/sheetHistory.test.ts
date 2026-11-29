import { describe, expect, it } from 'vitest'
import { sheetIdOf, withSheetId } from './sheetHistory'

describe('sheet history state', () => {
  it('marks an entry with the sheet id and reads it back', () => {
    expect(sheetIdOf(withSheetId(null, 's1'))).toBe('s1')
  })

  it('finds no sheet in ordinary entries', () => {
    expect(sheetIdOf(null)).toBeUndefined()
    expect(sheetIdOf(undefined)).toBeUndefined()
    expect(sheetIdOf({ navDirection: 'back' })).toBeUndefined()
    expect(sheetIdOf({ sheet: 42 })).toBeUndefined()
  })

  it("keeps the screen's own state but drops a slide hint", () => {
    expect(withSheetId({ rideId: 'r7', navDirection: 'back' }, 's2')).toEqual({
      rideId: 'r7',
      navDirection: undefined,
      sheet: 's2',
    })
  })
})
