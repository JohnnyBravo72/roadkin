import { distanceM } from '../recording/track'

/** A point on the map as [longitude, latitude], the order MapLibre and GeoJSON use. */
export type LngLat = [number, number]

/**
 * OpenFreeMap (free, no account, no key; D3). Liberty names fuel stations, cafés and car
 * parks, which is what choosing a meeting point needs: OpenFreeMap's dark styles show none.
 * If OpenFreeMap goes down, see ARCHITECTURE.md (Maps): only this address and the style's
 * tile, font and sprite addresses change.
 */
export const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'

/** All of Latvia on a phone, for a picker with no point yet and no known position. */
export const LATVIA_VIEW = { center: [24.6, 56.85] as LngLat, zoom: 6 }

/** Close enough to read street names and pick a place. */
export const POINT_ZOOM = 15

/**
 * A pin this close to the phone gets the "meet at a public place" hint (decision L, D46).
 * Checked on the phone only; the phone's position is never stored or sent.
 */
export const NEAR_PHONE_M = 300

export function isNearPhone(pin: LngLat | null, phone: LngLat | null): boolean {
  if (!pin || !phone) return false
  const at = ([lon, lat]: LngLat) => ({ lat, lon })
  return distanceM(at(pin), at(phone)) <= NEAR_PHONE_M
}

/** OpenStreetMap's copyright page, which the ODbL credit links to wherever its data shows. */
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright'

const LINKS = {
  openFreeMap: 'https://openfreemap.org',
  openMapTiles: 'https://www.openmaptiles.org/',
  osmCopyright: OSM_COPYRIGHT_URL,
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function link(href: string, text: string): string {
  return `<a href="${href}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`
}

/**
 * The credit every map shows: OpenFreeMap, the OpenMapTiles schema its tiles follow, and
 * "© OpenStreetMap contributors" linking to OpenStreetMap's copyright page, as the ODbL
 * requires. `osm` is that last text in the rider's language.
 */
export function mapCredit(osm: string): string {
  return [
    link(LINKS.openFreeMap, 'OpenFreeMap'),
    link(LINKS.openMapTiles, '© OpenMapTiles'),
    link(LINKS.osmCopyright, osm),
  ].join(' ')
}

/** What withCredit needs of a style: its sources. MapLibre's full type fits. */
interface StyleWithSources {
  sources: Record<string, { type: string }>
}

/**
 * The style with our credit on its vector tiles. OpenFreeMap's own credit says "Data from
 * OpenStreetMap"; a source's attribution in the style wins over the one its tiles declare,
 * so every map built from this style shows the wording above. The shaded relief (Natural
 * Earth, public domain) needs none.
 */
export function withCredit<S extends StyleWithSources>(style: S, credit: string): S {
  const sources = Object.fromEntries(
    Object.entries(style.sources).map(([id, source]) => [
      id,
      source.type === 'vector' ? { ...source, attribution: credit } : source,
    ]),
  )
  return { ...style, sources }
}
