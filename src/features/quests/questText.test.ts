import { describe, expect, it } from 'vitest'
import { boundsOf, inBaltics } from '../map/points'
import { nextCheckpoint } from './questText'

const three = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

describe('nextCheckpoint', () => {
  it('is the first without a check-in; one whose photo is still due is not checked in', () => {
    expect(nextCheckpoint(three, undefined)?.id).toBe('a')
    expect(nextCheckpoint(three, { a: 'done', b: 'checking' })?.id).toBe('c')
    expect(nextCheckpoint(three, { a: 'done', b: 'awaitingPhoto' })?.id).toBe('b')
    expect(nextCheckpoint(three, { a: 'done', b: 'done', c: 'done' })).toBeNull()
  })
})

describe('marks on the map', () => {
  it('fit in their box, also a single one', () => {
    expect(boundsOf([])).toBeNull()
    expect(boundsOf([[24, 57]])).toEqual([
      [24, 57],
      [24, 57],
    ])
    expect(
      boundsOf([
        [24, 57],
        [23, 58],
      ]),
    ).toEqual([
      [23, 57],
      [24, 58],
    ])
  })

  it('stay in the Baltics', () => {
    expect(inBaltics([24, 57])).toBe(true)
    expect(inBaltics([57, 24])).toBe(false)
  })
})
