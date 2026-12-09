import { describe, expect, it } from 'vitest'
import { ICON_NAMES } from '../../components/icons/iconNames'
import sprite from '../../components/icons/icons.svg?raw'
import { BIKE_TYPES, bikeTypeIcon } from './bikeTypes'

describe('bike types (D16, D41)', () => {
  it('has the nine types the database allows, in the picker order', () => {
    expect(BIKE_TYPES).toEqual([
      'cruiser',
      'sport',
      'enduro',
      'adventure',
      'naked',
      'touring',
      'scooter',
      'classic',
      'other',
    ])
  })

  it('gives every type an icon from the sprite, a different one for each but "other"', () => {
    const icons = BIKE_TYPES.map(bikeTypeIcon)
    for (const icon of icons) {
      expect(ICON_NAMES).toContain(icon)
      expect(sprite).toContain(`<symbol id="i-${icon}"`)
    }
    expect(new Set(icons).size).toBe(BIKE_TYPES.length)
    expect(bikeTypeIcon('other')).toBe('moto')
  })

  it('uses the generic motorcycle for a bike without a type, or a code it does not know', () => {
    expect(bikeTypeIcon(null)).toBe('moto')
    expect(bikeTypeIcon(undefined)).toBe('moto')
    expect(bikeTypeIcon('superbike')).toBe('moto')
  })
})
