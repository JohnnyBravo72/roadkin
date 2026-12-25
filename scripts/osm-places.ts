/**
 * Our own OpenStreetMap places for Latvia (M12 task 1, RK-076, D58; docs/ARCHITECTURE.md §4).
 *
 * Run by the GitHub Actions job "OpenStreetMap places" (.github/workflows/osm-places.yml), never
 * against public Overpass servers: the job downloads Geofabrik's Latvia file, keeps the places with
 * osmium, exports them as GeoJSON lines, and this script turns them into one file per kind:
 *
 *   node scripts/osm-places.ts places.geojsonseq public/places
 *
 * Each place keeps its name, kind, one point, and its phone, website and opening hours when it has
 * them; nothing else. The files are a derivative of the OpenStreetMap database and stay under the
 * ODbL: each says so, with "© OpenStreetMap contributors". The app loads a file only when the map
 * or Pitstop needs it; it is not in the offline shell.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const PLACE_KINDS = ['fuel', 'view', 'eat', 'stay', 'shop', 'service', 'rent'] as const
export type PlaceKind = (typeof PLACE_KINDS)[number]

type Tags = Record<string, unknown>
type Position = [number, number]

interface Geometry {
  type: string
  coordinates: unknown
}

interface OsmFeature {
  type: 'Feature'
  geometry: Geometry | null
  properties: Tags | null
}

export interface Place {
  type: 'Feature'
  id: string
  geometry: { type: 'Point'; coordinates: Position }
  properties: {
    kind: PlaceKind
    name: string | null
    phone?: string
    website?: string
    opening_hours?: string
  }
}

const EAT = new Set(['restaurant', 'cafe', 'fast_food'])
const STAY = new Set(['hotel', 'motel', 'guest_house', 'hostel', 'camp_site', 'chalet'])

/** Which of our kinds an OpenStreetMap object is, or null to leave it out. */
export function kindOf(tags: Tags): PlaceKind | null {
  if (tags.amenity === 'fuel') return 'fuel'
  if (tags.tourism === 'viewpoint') return 'view'
  if (tags.amenity === 'motorcycle_rental') return 'rent'
  if (tags.shop === 'motorcycle_repair') return 'service'
  if (tags.shop === 'motorcycle') return tags.rental === 'yes' ? 'rent' : 'shop'
  if (typeof tags.amenity === 'string' && EAT.has(tags.amenity)) return 'eat'
  if (typeof tags.tourism === 'string' && STAY.has(tags.tourism)) return 'stay'
  return null
}

const isPosition = (value: unknown): value is Position =>
  Array.isArray(value) &&
  value.length >= 2 &&
  typeof value[0] === 'number' &&
  typeof value[1] === 'number'

/** Every position in a geometry's coordinates, however deep. */
function positions(coordinates: unknown): Position[] {
  if (isPosition(coordinates)) return [coordinates]
  if (!Array.isArray(coordinates)) return []
  return coordinates.flatMap((part) => positions(part))
}

/** One point for the place: itself, or the middle of its outline. Six decimals (about 10 cm). */
export function pointOf(geometry: Geometry | null): Position | null {
  if (!geometry) return null
  const all = positions(geometry.coordinates)
  if (all.length === 0) return null
  const lng = all.reduce((sum, p) => sum + p[0], 0) / all.length
  const lat = all.reduce((sum, p) => sum + p[1], 0) / all.length
  const round = (value: number) => Math.round(value * 1e6) / 1e6
  return [round(lng), round(lat)]
}

const text = (value: unknown, max: number): string | undefined => {
  if (typeof value !== 'string') return undefined
  const tidy = value.trim()
  return tidy && tidy.length <= max ? tidy : undefined
}

/** Only web addresses: never a script or anything else that a link could open. */
const website = (value: unknown): string | undefined => {
  const url = text(value, 300)
  return url && /^https?:\/\//i.test(url) ? url : undefined
}

/**
 * The place we keep from one exported object, or null to leave it out. Places to eat and stay,
 * and shops, keep only those with a name; fuel stations and viewpoints keep all (a brand stands
 * in for a fuel station's missing name).
 */
export function toPlace(feature: OsmFeature): Place | null {
  const tags = feature.properties ?? {}
  const kind = kindOf(tags)
  if (!kind) return null
  const point = pointOf(feature.geometry)
  if (!point) return null
  const name = text(tags.name, 120) ?? (kind === 'fuel' ? text(tags.brand, 120) : undefined)
  if (!name && kind !== 'fuel' && kind !== 'view') return null
  const type = String(tags['@type'] ?? 'node')
  const id = `${type[0]}${String(tags['@id'] ?? '')}`
  const properties: Place['properties'] = { kind, name: name ?? null }
  const phone = text(tags.phone ?? tags['contact:phone'], 60)
  const site = website(tags.website ?? tags['contact:website'])
  const hours = text(tags.opening_hours, 255)
  if (phone) properties.phone = phone
  if (site) properties.website = site
  if (hours) properties.opening_hours = hours
  return { type: 'Feature', id, geometry: { type: 'Point', coordinates: point }, properties }
}

/** RFC 8142's record separator, which osmium writes before each line by default. */
const RECORD_SEPARATOR = String.fromCharCode(0x1e)

/** Reads GeoJSON lines (RFC 8142, with or without its record separators). */
export function readLines(source: string): OsmFeature[] {
  return source
    .split('\n')
    .map((line) => (line.startsWith(RECORD_SEPARATOR) ? line.slice(1) : line).trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as OsmFeature)
}

/** The places of each kind, sorted by id so a new extract changes only what changed. */
export function byKind(features: OsmFeature[]): Record<PlaceKind, Place[]> {
  const out = Object.fromEntries(PLACE_KINDS.map((kind) => [kind, [] as Place[]])) as Record<
    PlaceKind,
    Place[]
  >
  const seen = new Set<string>()
  for (const feature of features) {
    const place = toPlace(feature)
    if (!place || seen.has(place.id)) continue
    seen.add(place.id)
    out[place.properties.kind].push(place)
  }
  for (const kind of PLACE_KINDS) out[kind].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  return out
}

/** One file's content: the places, the licence and the attribution they need, and the date. */
export function placesFile(places: Place[], generated: string) {
  return {
    type: 'FeatureCollection',
    attribution: '© OpenStreetMap contributors',
    copyright: 'https://www.openstreetmap.org/copyright',
    license: 'Open Database License (ODbL) 1.0, https://opendatacommons.org/licenses/odbl/1-0/',
    generated,
    features: places,
  }
}

if (process.argv[1]?.endsWith('osm-places.ts')) {
  const [input, outDir] = process.argv.slice(2)
  if (!input || !outDir) {
    console.error('Usage: node scripts/osm-places.ts <places.geojsonseq> <out dir>')
    process.exit(1)
  }
  const generated = new Date().toISOString().slice(0, 10)
  const kinds = byKind(readLines(readFileSync(input, 'utf8')))
  mkdirSync(outDir, { recursive: true })
  for (const kind of PLACE_KINDS) {
    writeFileSync(
      join(outDir, `${kind}.geojson`),
      JSON.stringify(placesFile(kinds[kind], generated)),
    )
    console.log(`${kind}: ${kinds[kind].length}`)
  }
}
