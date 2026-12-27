import { describe, expect, it } from 'vitest'
import { filterRoutes, inBand, pickRandomRoute, sketchPath } from './routeText'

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

describe('Random (RK-134)', () => {
  it('puts a route in one band only, its upper number included', () => {
    expect(inBand(40, 'upTo40')).toBe(true)
    expect(inBand(40, 'from40to80')).toBe(false)
    expect(inBand(80, 'from40to80')).toBe(true)
    expect(inBand(80.1, 'from80to150')).toBe(true)
    expect(inBand(400, 'over150')).toBe(true)
    expect(inBand(null, 'upTo40')).toBe(false)
  })

  const library = [
    { id: 'short', routeKm: 25 },
    { id: 'coast', routeKm: 52 },
    { id: 'forest', routeKm: 78.5 },
    { id: 'long', routeKm: 210 },
  ]

  it('picks among the routes in the band that the rider has not saved', () => {
    const saved = new Set(['coast'])
    expect(pickRandomRoute(library, 'from40to80', saved, () => 0)?.id).toBe('forest')
    expect(pickRandomRoute(library, 'from40to80', new Set(), () => 0)?.id).toBe('coast')
    expect(pickRandomRoute(library, 'from40to80', new Set(), () => 0.999)?.id).toBe('forest')
  })

  it('finds none when every route in the band is saved, or there is none', () => {
    expect(pickRandomRoute(library, 'upTo40', new Set(['short']))).toBeNull()
    expect(pickRandomRoute(library, 'from80to150', new Set())).toBeNull()
  })
})
