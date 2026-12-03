import { describe, expect, it } from 'vitest'
import { fuelRangeValue, NAME_MAX_LENGTH, textValue, tidyText } from './profileFields'

describe('tidyText', () => {
  it('turns control characters and runs of spaces into single spaces, trimmed', () => {
    expect(tidyText('  Rider\t\tF\nSecond  line  ')).toBe('Rider F Second line')
  })
})

describe('textValue', () => {
  it('is null when empty or only spaces', () => {
    expect(textValue('', NAME_MAX_LENGTH)).toBeNull()
    expect(textValue(' \t\n ', NAME_MAX_LENGTH)).toBeNull()
  })

  it('cuts to the limit in characters, as the database counts them', () => {
    expect(textValue('x'.repeat(70), NAME_MAX_LENGTH)).toHaveLength(60)
    // One emoji is one character in the database but two in JavaScript's length.
    expect([...(textValue('🏍'.repeat(70), NAME_MAX_LENGTH) ?? '')]).toHaveLength(60)
  })

  it('never ends in a space after cutting', () => {
    expect(textValue(`${'x'.repeat(59)} yz`, NAME_MAX_LENGTH)).toBe('x'.repeat(59))
  })
})

describe('fuelRangeValue', () => {
  it('is null when empty', () => {
    expect(fuelRangeValue('')).toBeNull()
    expect(fuelRangeValue('  ')).toBeNull()
  })

  it.each([
    ['1', 1],
    ['320', 320],
    [' 450 ', 450],
    ['2000', 2000],
  ])('accepts %j', (raw, km) => {
    expect(fuelRangeValue(raw)).toBe(km)
  })

  it.each(['0', '2001', '9999', '12.5', '-5', 'far', '1e3'])('refuses %j', (raw) => {
    expect(fuelRangeValue(raw)).toBeUndefined()
  })
})
