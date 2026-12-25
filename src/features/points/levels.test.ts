import { describe, expect, it } from 'vitest'
import { levelOf } from './levels'

describe('levels (D29)', () => {
  it('start at level 1 with nothing earned', () => {
    expect(levelOf(0)).toEqual({ number: 1, next: 100, part: 0 })
  })

  it('follow the fixed thresholds', () => {
    expect(levelOf(99).number).toBe(1)
    expect(levelOf(100).number).toBe(2)
    expect(levelOf(450)).toEqual({ number: 3, next: 600, part: 0.5 })
    expect(levelOf(2200).number).toBe(7)
    expect(levelOf(5499).number).toBe(9)
  })

  it('stop at the top, with nothing beyond it', () => {
    expect(levelOf(5500)).toEqual({ number: 10, next: null, part: 1 })
    expect(levelOf(99999)).toEqual({ number: 10, next: null, part: 1 })
  })

  it('never go below level 1, even after points taken back', () => {
    expect(levelOf(-50).number).toBe(1)
  })
})
