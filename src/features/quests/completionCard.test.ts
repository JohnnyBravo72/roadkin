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
    expect(photoCells(4, 1080, 1000, 8)[3]).toEqual({ x: 544, y: 504, width: 536, height: 496 })
  })

  it.each([5, 6, 7, 8, 9])(
    'lays out %i photos in rows that fill the area, none over another',
    (count) => {
      const cells = photoCells(count, 1080, 1152, 8)
      expect(cells).toHaveLength(count)
      const right = Math.max(...cells.map((c) => c.x + c.width))
      const bottom = Math.max(...cells.map((c) => c.y + c.height))
      expect(right).toBeCloseTo(1080)
      expect(bottom).toBeCloseTo(1152)
      cells.forEach((a, i) =>
        cells.slice(i + 1).forEach((b) => {
          const apart =
            a.x + a.width <= b.x + 0.01 ||
            b.x + b.width <= a.x + 0.01 ||
            a.y + a.height <= b.y + 0.01 ||
            b.y + b.height <= a.y + 0.01
          expect(apart).toBe(true)
        }),
      )
    },
  )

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
