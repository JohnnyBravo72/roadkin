/**
 * Our own OpenStreetMap places for Latvia (M12 task 1, RK-076, D58; docs/ARCHITECTURE.md §4).
 *
 * Run by the GitHub Actions job "OpenStreetMap places" (.github/workflows/osm-places.yml), never
 * against public Overpass servers: the job downloads Geofabrik's Latvia file, keeps the places with
 * osmium, exports them as GeoJSON lines, and this script turns them into one file per kind. For
 * motorcycle shops, repair and rental it reads the tags: a car repair or tyre shop counts when it
 * is marked for motorcycles (`motorcycle=yes`, `service:motorcycle:repair=yes` and the like); a
 * name alone never does.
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

const isYes = (value: unknown) => typeof value === 'string' && /^(yes|only)$/i.test(value.trim())
const isNo = (value: unknown) => typeof value === 'string' && value.trim().toLowerCase() === 'no'
/** A list value such as `car;motorcycle` has this word. */
const lists = (value: unknown, word: string) =>
  typeof value === 'string' && value.split(';').some((part) => part.trim().toLowerCase() === word)

/** What a place says it does for motorcycles, in either scheme (`service:motorcycle:repair=yes`
 * or the older `motorcycle:repair=yes`). */
const offers = (tags: Tags, what: 'sales' | 'parts' | 'clothes' | 'repair' | 'tyres' | 'rental') =>
  isYes(tags[`service:motorcycle:${what}`]) || isYes(tags[`motorcycle:${what}`])

/** A car repair, tyre or parts shop, or a rental, marked as also for motorcycles. */
const forMotorcycles = (tags: Tags) =>
  isYes(tags.motorcycle) ||
  isYes(tags['service:vehicle:motorcycle']) ||
  lists(tags.tyres, 'motorcycle') ||
  lists(tags.rental, 'motorcycle')

/**
 * Which of our kinds an OpenStreetMap object is: none to leave it out. A motorcycle shop with a
 * workshop is in both Shops and Service, so a place may have more than one of the last three.
 */
export function kindsOf(tags: Tags): PlaceKind[] {
  if (tags.amenity === 'fuel') return ['fuel']
  if (tags.tourism === 'viewpoint') return ['view']
  if (typeof tags.amenity === 'string' && EAT.has(tags.amenity)) return ['eat']
  if (typeof tags.tourism === 'string' && STAY.has(tags.tourism)) return ['stay']
  const shop = typeof tags.shop === 'string' ? tags.shop : ''
  const moto = forMotorcycles(tags)
  const kinds: PlaceKind[] = []
  const sells =
    offers(tags, 'sales') ||
    offers(tags, 'parts') ||
    offers(tags, 'clothes') ||
    shop === 'motorcycle_parts' ||
    (shop === 'car_parts' && moto) ||
    (shop === 'clothes' && lists(tags.clothes, 'motorcycle'))
  const sellsNothing =
    isNo(tags['service:motorcycle:sales'] ?? tags['motorcycle:sales']) &&
    !offers(tags, 'parts') &&
    !offers(tags, 'clothes')
  if (sells || (shop === 'motorcycle' && !sellsNothing)) kinds.push('shop')
  if (
    offers(tags, 'repair') ||
    offers(tags, 'tyres') ||
    shop === 'motorcycle_repair' ||
    tags.craft === 'motorcycle_repair' ||
    ((shop === 'car_repair' || shop === 'tyres') && moto)
  )
    kinds.push('service')
  if (
    offers(tags, 'rental') ||
    tags.amenity === 'motorcycle_rental' ||
    (shop === 'motorcycle' && isYes(tags.rental)) ||
    ((tags.amenity === 'car_rental' || tags.amenity === 'vehicle_rental' || shop === 'rental') &&
      moto)
  )
    kinds.push('rent')
  if (kinds.length === 0 && shop === 'motorcycle') kinds.push('shop')
  return kinds
}

const MOTO_KINDS = new Set<PlaceKind>(['shop', 'service', 'rent'])
const OWN_SHOPS = ['motorcycle', 'motorcycle_repair', 'car_repair', 'tyres']
const PARTS_SHOPS = ['car_parts', 'motorcycle_parts', 'clothes']
const RENTALS = ['motorcycle_rental', 'car_rental', 'vehicle_rental']

/** For the job's log: where the motorcycle places come from. */
const MOTO_SOURCES: [string, (tags: Tags) => boolean][] = [
  ['shop=motorcycle', (t) => t.shop === 'motorcycle'],
  [
    'shop or craft=motorcycle_repair',
    (t) => t.shop === 'motorcycle_repair' || t.craft === 'motorcycle_repair',
  ],
  ['car repair and tyre shops', (t) => t.shop === 'car_repair' || t.shop === 'tyres'],
  ['parts and clothes shops', (t) => PARTS_SHOPS.includes(String(t.shop))],
  ['rentals', (t) => RENTALS.includes(String(t.amenity)) || t.shop === 'rental'],
  [
    'other shops',
    (t) =>
      typeof t.shop === 'string' &&
      ![...OWN_SHOPS, ...PARTS_SHOPS, 'rental'].includes(t.shop) &&
      t.craft !== 'motorcycle_repair',
  ],
]

/** "Moto…" in a name, but not "Motors" or "Мотор". */
const MOTO_NAME = /(moto|мото)(?![rр])/iu
const NAMED_ONLY = new Set(['car_repair', 'tyres', 'car_parts', 'car', 'rental'])

/**
 * A car repair, tyre, parts or rental place whose name sounds like motorcycles but whose tags
 * don't say so. Left out (a name is a guess) and only counted, so the job's log says how many
 * places a mapper could mark.
 */
export function namedOnly(feature: OsmFeature): boolean {
  const tags = feature.properties ?? {}
  const where =
    (typeof tags.shop === 'string' && NAMED_ONLY.has(tags.shop)) ||
    tags.amenity === 'car_rental' ||
    tags.amenity === 'vehicle_rental'
  return (
    where &&
    typeof tags.name === 'string' &&
    MOTO_NAME.test(tags.name) &&
    kindsOf(tags).length === 0
  )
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

/** `n`, `w` or `r` and the OpenStreetMap id. */
const osmId = (tags: Tags) => `${String(tags['@type'] ?? 'node')[0]}${String(tags['@id'] ?? '')}`

/** Each object once: osmium may write a closed way twice, as a line and as an area. */
export function once(features: OsmFeature[]): OsmFeature[] {
  return [...new Map(features.map((f) => [osmId(f.properties ?? {}), f])).values()]
}

/**
 * The places we keep from one exported object, one for each of its kinds, or none to leave it
 * out. Places to eat and stay, shops, services and rentals keep only those with a name; fuel
 * stations and viewpoints keep all (a brand stands in for a fuel station's missing name).
 */
export function toPlaces(feature: OsmFeature): Place[] {
  const tags = feature.properties ?? {}
  const kinds = kindsOf(tags)
  if (kinds.length === 0) return []
  const point = pointOf(feature.geometry)
  if (!point) return []
  const name = text(tags.name, 120) ?? (kinds[0] === 'fuel' ? text(tags.brand, 120) : undefined)
  if (!name && kinds[0] !== 'fuel' && kinds[0] !== 'view') return []
  const id = osmId(tags)
  const phone = text(tags.phone ?? tags['contact:phone'], 60)
  const site = website(tags.website ?? tags['contact:website'])
  const hours = text(tags.opening_hours, 255)
  return kinds.map((kind) => {
    const properties: Place['properties'] = { kind, name: name ?? null }
    if (phone) properties.phone = phone
    if (site) properties.website = site
    if (hours) properties.opening_hours = hours
    return { type: 'Feature', id, geometry: { type: 'Point', coordinates: point }, properties }
  })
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
    for (const place of toPlaces(feature)) {
      const key = `${place.properties.kind}:${place.id}`
      if (seen.has(key)) continue
      seen.add(key)
      out[place.properties.kind].push(place)
    }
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

/**
 * index.json: how many places each file has, so Pitstop's Services can count them without
 * downloading the files, with the same attribution and licence.
 */
export function indexFile(kinds: Record<PlaceKind, Place[]>, generated: string) {
  const { attribution, copyright, license } = placesFile([], generated)
  return {
    attribution,
    copyright,
    license,
    generated,
    counts: Object.fromEntries(PLACE_KINDS.map((kind) => [kind, kinds[kind].length])),
  }
}

if (process.argv[1]?.endsWith('osm-places.ts')) {
  const [input, outDir] = process.argv.slice(2)
  if (!input || !outDir) {
    console.error('Usage: node scripts/osm-places.ts <places.geojsonseq> <out dir>')
    process.exit(1)
  }
  const generated = new Date().toISOString().slice(0, 10)
  const features = readLines(readFileSync(input, 'utf8'))
  const kinds = byKind(features)
  mkdirSync(outDir, { recursive: true })
  for (const kind of PLACE_KINDS) {
    writeFileSync(
      join(outDir, `${kind}.geojson`),
      JSON.stringify(placesFile(kinds[kind], generated)),
    )
    console.log(`${kind}: ${kinds[kind].length}`)
  }
  writeFileSync(join(outDir, 'index.json'), JSON.stringify(indexFile(kinds, generated)))
  // Counts only, each place once, for the log: which tags brought the motorcycle places in, and
  // how many places stay out until a mapper tags them for motorcycles.
  const each = once(features)
  const moto = each.filter((f) => toPlaces(f).some((p) => MOTO_KINDS.has(p.properties.kind)))
  console.log(`motorcycle places (shop, service or rent): ${moto.length}`)
  for (const [label, test] of MOTO_SOURCES) {
    console.log(`  from ${label}: ${moto.filter((f) => test(f.properties ?? {})).length}`)
  }
  console.log(`named for motorcycles but not tagged (left out): ${each.filter(namedOnly).length}`)
}
