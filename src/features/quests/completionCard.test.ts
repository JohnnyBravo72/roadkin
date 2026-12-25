import { describe, expect, it } from 'vitest'
import { coverCrop, photoCells, wrap } from './completionCard'

describe('the completion card', () => {
  it('lays out one to four photos', () => {
    expect(photoCells(1, 1080, 1000, 8)).toEqual([{ x: 0, y: 0, width: 1080, height: 1000 }])
    expect(photoCells(2, 1080, 1000, 8)).toEqual([
      { x: 0, y: 0, width: 536, height: 1000 },
      { x: 544, y: 0, width: 536, height: 1000 },
    ])
    expect(photoCells(3, 1080, 1000, 8)).toEqual([
      { x: 0, y: 0, width: 536, height: 1000 },
      { x: 544, y: 0, width: 536, height: 496 },
      { x: 544, y: 504, width: 536, height: 496 },
    ])
    expect(photoCells(4, 1080, 1000, 8)).toHaveLength(4)
  })

  it('fills a cell with the middle of a photo, never stretching it', () => {
    // A landscape photo in a square cell: its middle square.
    expect(coverCrop({ width: 1600, height: 1200 }, { width: 500, height: 500 })).toEqual({
      x: 200,
      y: 0,
      width: 1200,
      height: 1200,
    })
  })

  it('wraps a long title at whole words, ending the last line with … when it runs out', () => {
    const measure = (text: string) => text.length * 10
    expect(wrap(measure, 'Lighthouses of the gulf', 120, 3)).toEqual(['Lighthouses', 'of the gulf'])
    expect(wrap(measure, 'one two three four five six seven', 90, 2)).toEqual(['one two', 'three…'])
  })
})
