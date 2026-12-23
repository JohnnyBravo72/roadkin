import { describe, expect, it } from 'vitest'
import { checkpointError } from './checkpointFields'

const good = {
  name: { en: 'Daugavgrīva', lv: 'Daugavgrīva' },
  photoRule: { en: 'Your bike with the lighthouse', lv: 'Tavs motocikls ar bāku' },
  hint: {},
  point: { lat: 57.06, lng: 24.03 },
  radiusM: 200,
}

describe('a checkpoint before saving (M9 task 3)', () => {
  it('accepts one with its name and photo rule in English and Latvian', () => {
    expect(checkpointError(good)).toBeNull()
  })

  it.each([
    ['cpName', { name: { en: 'Daugavgrīva' } }],
    ['cpPhotoRule', { photoRule: { lv: 'Bāka' } }],
    ['cpHint', { hint: { en: 'x'.repeat(301) } }],
    ['cpPoint', { point: null }],
    ['cpOutside', { point: { lat: 24.03, lng: 57.06 } }],
    ['cpRadius', { radiusM: 250 }],
  ])('says what is wrong: %s', (error, change) => {
    expect(checkpointError({ ...good, ...change })).toBe(error)
  })
})
