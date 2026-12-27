import type { LngLat } from '../map/mapStyle'

/**
 * A library route as a GPX file for a GPS unit or another app (M12 task 4): its line as one track,
 * with its name. Made on the phone from what the route's page already has; nothing else is in it.
 */
const escapeXml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

export function routeGpx(name: string, line: LngLat[]): string {
  const points = line
    .map(([lng, lat]) => `<trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}"/>`)
    .join('')
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<gpx version="1.1" creator="RoadKin" xmlns="http://www.topografix.com/GPX/1/1">' +
    `<metadata><name>${escapeXml(name)}</name></metadata>` +
    `<trk><name>${escapeXml(name)}</name><trkseg>${points}</trkseg></trk>` +
    '</gpx>\n'
  )
}

/** "roadkin-coast-north-of-riga.gpx": the name in plain letters, or "roadkin-route.gpx". */
export function gpxFileName(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
  return `roadkin-${slug || 'route'}.gpx`
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The link Share sends: the app's root with the route's id, which GitHub Pages answers with 200. */
export function routeLink(routeId: string, root: string): string {
  return `${root}?route=${encodeURIComponent(routeId)}`
}

/**
 * Runs once at start-up, before the router reads the address: a shared route link
 * (/roadkin/?route=<id>) becomes the route's page and `route` leaves the address. A route's page is
 * open signed out too (D32), so nothing is kept for after Sign in. `base` is the app's base path.
 */
export function takeRouteLinkFromAddress(base: string): boolean {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('route')) return false
  const id = (url.searchParams.get('route') ?? '').trim().toLowerCase()
  url.searchParams.delete('route')
  const rest = `${url.search}${url.hash}`
  if (!UUID.test(id)) {
    window.history.replaceState(window.history.state, '', `${url.pathname}${rest}`)
    return false
  }
  const root = base.endsWith('/') ? base : `${base}/`
  window.history.replaceState(window.history.state, '', `${root}routes/${id}${rest}`)
  return true
}
