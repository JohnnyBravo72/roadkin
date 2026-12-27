import type { TFunction } from 'i18next'
import type { LngLat } from '../map/mapStyle'
import type { RouteCard, RouteKind } from '../../lib/api/routes'

/** The library's filters (DESIGN.md, Route library): all, one kind of road, or learner-friendly. */
export type RouteFilter = 'all' | RouteKind | 'learner'

export function filterRoutes<T extends Pick<RouteCard, 'kinds' | 'learnerFriendly'>>(
  routes: T[],
  filter: RouteFilter,
): T[] {
  if (filter === 'all') return routes
  if (filter === 'learner') return routes.filter((route) => route.learnerFriendly)
  return routes.filter((route) => route.kinds.includes(filter))
}

/** "Starts in Rīga" or "Starts near Talsi"; nothing without a town. */
export function startText(
  route: Pick<RouteCard, 'startTown' | 'startNear'>,
  t: TFunction,
): string | null {
  if (!route.startTown) return null
  return t(route.startNear ? 'routes.startsNear' : 'routes.startsIn', { town: route.startTown })
}

/**
 * A route's outline as an SVG path in a 100 × 60 box, kept to its shape (east–west shortened by
 * the latitude, as on a map), with room for the line's width at the edges.
 */
export function sketchPath(line: LngLat[], width = 100, height = 60, pad = 6): string | null {
  if (line.length < 2) return null
  const midLat = line.reduce((sum, [, lat]) => sum + lat, 0) / line.length
  const k = Math.cos((midLat * Math.PI) / 180)
  const xs = line.map(([lng]) => lng * k)
  const ys = line.map(([, lat]) => -lat)
  const [minX, maxX] = [Math.min(...xs), Math.max(...xs)]
  const [minY, maxY] = [Math.min(...ys), Math.max(...ys)]
  const scale = Math.min(
    (width - 2 * pad) / Math.max(maxX - minX, 1e-9),
    (height - 2 * pad) / Math.max(maxY - minY, 1e-9),
  )
  const offX = (width - (maxX - minX) * scale) / 2
  const offY = (height - (maxY - minY) * scale) / 2
  return xs
    .map((x, i) => {
      const px = (offX + (x - minX) * scale).toFixed(1)
      const py = (offY + (ys[i] - minY) * scale).toFixed(1)
      return `${i === 0 ? 'M' : 'L'}${px} ${py}`
    })
    .join(' ')
}
