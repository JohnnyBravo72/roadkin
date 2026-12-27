import { describe, expect, it } from 'vitest'
import { filterRoutes, sketchPath } from './routeText'

const routes = [
  { id: 'a', kinds: ['coast' as const], learnerFriendly: true },
  { id: 'b', kinds: ['forest' as const, 'castles' as const], learnerFriendly: false },
  { id: 'c', kinds: [], learnerFriendly: false },
]

describe('filterRoutes', () => {
  it('shows all, one kind of road, or the learner-friendly ones', () => {
    expect(filterRoutes(routes, 'all').map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(filterRoutes(routes, 'castles').map((r) => r.id)).toEqual(['b'])
    expect(filterRoutes(routes, 'learner').map((r) => r.id)).toEqual(['a'])
    expect(filterRoutes(routes, 'abroad')).toEqual([])
  })
})

describe('sketchPath', () => {
  it('fits the line in the box, north up, keeping its shape', () => {
    // Due north for 0.1° of latitude, then due east as far on the ground.
    const east = 0.1 / Math.cos((57.05 * Math.PI) / 180)
    const path = sketchPath([
      [24, 57],
      [24, 57.1],
      [24 + east, 57.1],
    ])
    const points = path!
      .split(/[ML]/)
      .filter(Boolean)
      .map((pair) => pair.trim().split(' ').map(Number))
    // The first point is at the bottom left, the second straight above it, the last to its right.
    expect(points[0][0]).toBeCloseTo(points[1][0], 0)
    expect(points[0][1]).toBeGreaterThan(points[1][1])
    expect(points[2][1]).toBeCloseTo(points[1][1], 0)
    // About as wide as high: a 48 px square in the 100 × 60 box with its 6 px margin.
    expect(points[2][0] - points[1][0]).toBeCloseTo(points[0][1] - points[1][1], 0)
    for (const [x, y] of points) {
      expect(x).toBeGreaterThanOrEqual(6)
      expect(x).toBeLessThanOrEqual(94)
      expect(y).toBeGreaterThanOrEqual(6)
      expect(y).toBeLessThanOrEqual(54)
    }
  })

  it('draws nothing for a single point', () => {
    expect(sketchPath([[24, 57]])).toBeNull()
  })
})
