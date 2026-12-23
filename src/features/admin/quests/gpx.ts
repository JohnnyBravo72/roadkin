import type { LngLat } from '../../map/mapStyle'

/**
 * A route from a GPX file (M9 task 3, part 3b), as any route planner writes one: its track points
 * (or route points), thinned so a long route stays light. It never leaves the admin's phone but as
 * the line saved on the quest. Not for riders' own tracks (CLAUDE.md: those need their OK).
 */
export type GpxError = 'gpxUnreadable' | 'gpxEmpty' | 'gpxOutside' | 'gpxTooLarge'

export const GPX_MAX_BYTES = 5 * 1024 * 1024
export const ROUTE_MAX_POINTS = 2000

const inBaltics = ([lng, lat]: LngLat) => lat >= 53.5 && lat <= 60 && lng >= 20 && lng <= 28.5
const round6 = (n: number) => Math.round(n * 1e6) / 1e6

/** Metres between two points, near enough at Latvia's latitude (equirectangular). */
function metres([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const rad = Math.PI / 180
  const x = (lng2 - lng1) * rad * Math.cos(((lat1 + lat2) / 2) * rad)
  const y = (lat2 - lat1) * rad
  return Math.sqrt(x * x + y * y) * 6_371_000
}

/** How far a point is from the segment a–b, in metres. */
function offLine(p: LngLat, a: LngLat, b: LngLat): number {
  const ab = metres(a, b)
  if (ab === 0) return metres(p, a)
  const ap = metres(a, p)
  const bp = metres(b, p)
  const s = (ab + ap + bp) / 2
  const area = Math.sqrt(Math.max(0, s * (s - ab) * (s - ap) * (s - bp)))
  return (2 * area) / ab
}

/** Douglas–Peucker: the points that matter, within `tolerance` metres. */
export function thin(points: LngLat[], tolerance: number): LngLat[] {
  if (points.length < 3) return points
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()!
    let worst = 0
    let index = -1
    for (let i = first + 1; i < last; i++) {
      const distance = offLine(points[i], points[first], points[last])
      if (distance > worst) {
        worst = distance
        index = i
      }
    }
    if (index > 0 && worst > tolerance) {
      keep[index] = 1
      stack.push([first, index], [index, last])
    }
  }
  return points.filter((_, i) => keep[i] === 1)
}

/** The route's length in kilometres, to one decimal. */
export function routeKm(points: LngLat[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) total += metres(points[i - 1], points[i])
  return Math.round(total / 100) / 10
}

export function readGpx(
  text: string,
): { ok: true; points: LngLat[] } | { ok: false; error: GpxError } {
  if (text.length > GPX_MAX_BYTES) return { ok: false, error: 'gpxTooLarge' }
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) return { ok: false, error: 'gpxUnreadable' }
  let nodes = Array.from(doc.getElementsByTagName('trkpt'))
  if (!nodes.length) nodes = Array.from(doc.getElementsByTagName('rtept'))
  const points: LngLat[] = []
  for (const node of nodes) {
    const latText = node.getAttribute('lat')
    const lngText = node.getAttribute('lon')
    if (latText === null || lngText === null) continue
    const lat = Number(latText)
    const lng = Number(lngText)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
    const last = points.at(-1)
    if (!last || last[0] !== lng || last[1] !== lat) points.push([lng, lat])
  }
  if (points.length < 2) return { ok: false, error: 'gpxEmpty' }
  if (!points.every(inBaltics)) return { ok: false, error: 'gpxOutside' }
  let tolerance = 5
  let thinned = thin(points, tolerance)
  while (thinned.length > ROUTE_MAX_POINTS) {
    tolerance *= 2
    thinned = thin(points, tolerance)
  }
  return { ok: true, points: thinned.map(([lng, lat]) => [round6(lng), round6(lat)]) }
}
