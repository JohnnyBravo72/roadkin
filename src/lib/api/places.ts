import type { LngLat } from '../../features/map/mapStyle'
import type { KinApiResult } from './kin'

/**
 * Our own OpenStreetMap places for Latvia (M12 task 1, RK-076, D58): `public/places/*.geojson`,
 * made by the places job (scripts/osm-places.ts) and served with the app, never fetched from
 * Overpass. Each file is read once a visit, only when a screen needs it; `index.json` says how
 * many places each has. Wherever these places show, "© OpenStreetMap contributors" links to its
 * copyright page (OsmCredit).
 */
export const PLACE_KINDS = ['fuel', 'view', 'eat', 'stay', 'shop', 'service', 'rent'] as const
export type PlaceKind = (typeof PLACE_KINDS)[number]

export interface OsmPlace {
  /** `n`, `w` or `r` and the OpenStreetMap id. */
  id: string
  kind: PlaceKind
  /** A fuel station's brand when it has no name; a viewpoint may have neither. */
  name: string | null
  point: LngLat
  phone: string | null
  website: string | null
  /** OpenStreetMap's own wording, e.g. "Mo-Fr 09:00-18:00; Sa 10:00-14:00". */
  openingHours: string | null
}

export type PlaceCounts = Record<PlaceKind, number>

const url = (file: string) => `${import.meta.env.BASE_URL}places/${file}`

async function readJson(file: string): Promise<KinApiResult<unknown>> {
  try {
    const response = await fetch(url(file))
    if (!response.ok) return { ok: false, error: 'unknown' }
    return { ok: true, value: (await response.json()) as unknown }
  } catch {
    return { ok: false, error: 'network' }
  }
}

const isKind = (value: unknown): value is PlaceKind =>
  (PLACE_KINDS as readonly unknown[]).includes(value)
const optional = (value: unknown) => (typeof value === 'string' && value ? value : null)

/** One place from its file, or null when it isn't one (the files are ours, but checked anyway). */
export function toOsmPlace(feature: unknown): OsmPlace | null {
  const f = feature as {
    id?: unknown
    geometry?: { coordinates?: unknown }
    properties?: Record<string, unknown>
  }
  const coordinates = f?.geometry?.coordinates
  const kind = f?.properties?.kind
  if (typeof f?.id !== 'string' || !isKind(kind) || !Array.isArray(coordinates)) return null
  const [lng, lat] = coordinates as unknown[]
  if (typeof lng !== 'number' || typeof lat !== 'number') return null
  // Only web addresses become links, whatever a file says.
  const website = optional(f.properties?.website)
  return {
    id: f.id,
    kind,
    name: optional(f.properties?.name),
    point: [lng, lat],
    phone: optional(f.properties?.phone),
    website: website && /^https?:\/\//i.test(website) ? website : null,
    openingHours: optional(f.properties?.opening_hours),
  }
}

let counts: Promise<KinApiResult<PlaceCounts>> | null = null
const files = new Map<PlaceKind, Promise<KinApiResult<OsmPlace[]>>>()

/** How many places of each kind there are (index.json). A failed read is tried again next time. */
export function placeCounts(): Promise<KinApiResult<PlaceCounts>> {
  counts ??= readJson('index.json').then((result) => {
    if (!result.ok) {
      counts = null
      return result
    }
    const raw = ((result.value as { counts?: Record<string, unknown> })?.counts ?? {}) as Record<
      string,
      unknown
    >
    const value = Object.fromEntries(
      PLACE_KINDS.map((kind) => [kind, typeof raw[kind] === 'number' ? raw[kind] : 0]),
    ) as PlaceCounts
    return { ok: true, value }
  })
  return counts
}

/** Every place of one kind. A failed read is tried again next time. */
export function placesOf(kind: PlaceKind): Promise<KinApiResult<OsmPlace[]>> {
  const known = files.get(kind)
  if (known) return known
  const loading = readJson(`${kind}.geojson`).then((result): KinApiResult<OsmPlace[]> => {
    if (!result.ok) {
      files.delete(kind)
      return result
    }
    const features = (result.value as { features?: unknown[] })?.features ?? []
    const places = features.map(toOsmPlace).filter((p): p is OsmPlace => p?.kind === kind)
    return { ok: true, value: places }
  })
  files.set(kind, loading)
  return loading
}

/** For tests: forget what was read. */
export function forgetPlaces() {
  counts = null
  files.clear()
}
