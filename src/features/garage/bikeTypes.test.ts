import { describe, expect, it } from 'vitest'
import { ICON_NAMES } from '../../components/icons/iconNames'
import sprite from '../../components/icons/icons.svg?raw'
import { BIKE_TYPES, bikeTypeIcon } from './bikeTypes'

describe('bike types (D16, D41, D66)', () => {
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

  it('draws every bike-type icon as a filled silhouette (D66)', () => {
    for (const icon of new Set(BIKE_TYPES.map(bikeTypeIcon))) {
      const symbol = sprite.match(new RegExp(`<symbol id="i-${icon}"[^]*?</symbol>`))?.[0] ?? ''
      expect(symbol, icon).toContain('fill="currentColor"')
    }
  })

  it('gives every type its own icon from the sprite', () => {
    const icons = BIKE_TYPES.map(bikeTypeIcon)
    for (const icon of icons) {
      expect(ICON_NAMES).toContain(icon)
      expect(sprite).toContain(`<symbol id="i-${icon}"`)
    }
    expect(new Set(icons).size).toBe(BIKE_TYPES.length)
    expect(bikeTypeIcon('other')).toBe('bike-other')
  })

  it('uses the generic motorcycle for a bike without a type, or a code it does not know', () => {
    expect(bikeTypeIcon(null)).toBe('bike-other')
    expect(bikeTypeIcon(undefined)).toBe('bike-other')
    expect(bikeTypeIcon('superbike')).toBe('bike-other')
  })
})
