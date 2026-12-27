import { shownCategories } from '../../lib/api/categories'
import type { KinApiResult } from '../../lib/api/kin'
import { pitstopPartners, type PartnerTexts } from '../../lib/api/partners'
import { placesOf, type PlaceKind } from '../../lib/api/places'
import { questCheckpointPlaces } from '../../lib/api/quests'
import { roadReports, type RoadReport } from '../../lib/api/roadReports'
import { partnerPath, placePath, questPath } from '../../app/paths'
import type { LngLat } from './mapStyle'

/**
 * The Map tab's layers (M12 task 5, RK-076, D57, D58). Road reports need an account. There is no
 * Riders and no Radar layer (D30, D44). Each layer is read only once it is shown; nothing asks
 * with the rider's position.
 */
export const MAP_LAYERS = ['reports', 'garages', 'food', 'fuel', 'views', 'checkpoints'] as const
export type MapLayer = (typeof MAP_LAYERS)[number]

export interface MapItem {
  key: string
  layer: MapLayer
  /** Null for a fuel station or viewpoint OpenStreetMap has no name for. */
  name: string | PartnerTexts | null
  /** Under the name: a checkpoint's quest. */
  detail: PartnerTexts | null
  source: 'partner' | 'osm' | 'quest' | 'report'
  /** A road report, which has Still there and Gone instead of a page. */
  report?: RoadReport
  sponsored: boolean
  point: LngLat
  /** Its page. */
  to: string
}

/** Where a layer's items come from: Pitstop categories, and an OpenStreetMap file. */
const PLACES: Record<
  Exclude<MapLayer, 'checkpoints' | 'reports'>,
  { categories: string[]; osm: PlaceKind }
> = {
  garages: { categories: ['service', 'tow'], osm: 'service' },
  food: { categories: ['eat'], osm: 'eat' },
  fuel: { categories: [], osm: 'fuel' },
  views: { categories: [], osm: 'view' },
}

async function checkpoints(): Promise<KinApiResult<MapItem[]>> {
  const result = await questCheckpointPlaces()
  if (!result.ok) return result
  return {
    ok: true,
    value: result.value.map((one) => ({
      key: `checkpoint-${one.id}`,
      layer: 'checkpoints',
      name: one.name,
      detail: one.questTitle,
      source: 'quest',
      sponsored: false,
      point: one.point,
      to: questPath(one.questId),
    })),
  }
}

async function reports(): Promise<KinApiResult<MapItem[]>> {
  const result = await roadReports()
  if (!result.ok) return result
  return {
    ok: true,
    value: result.value.map((report) => ({
      key: `report-${report.id}`,
      layer: 'reports',
      name: null,
      detail: null,
      source: 'report',
      report,
      sponsored: false,
      point: report.point,
      to: '',
    })),
  }
}

/** Partners of these categories, at each of their places; none from a category that is hidden. */
async function partners(layer: MapLayer, slugs: string[]): Promise<KinApiResult<MapItem[]>> {
  if (slugs.length === 0) return { ok: true, value: [] }
  const [list, shown] = await Promise.all([pitstopPartners(), shownCategories()])
  if (!list.ok) return list
  if (!shown.ok) return shown
  const open = shown.value.map((category) => category.slug).filter((slug) => slugs.includes(slug))
  return {
    ok: true,
    value: list.value
      .filter((partner) => open.includes(partner.category))
      .flatMap((partner) =>
        partner.places.map((place) => ({
          key: `partner-${place.id}`,
          layer,
          name: partner.name,
          detail: null,
          source: 'partner' as const,
          sponsored: partner.sponsored,
          point: [place.lng, place.lat] as LngLat,
          to: partnerPath(partner.id),
        })),
      ),
  }
}

/** A layer's items; `complete` is false when one of its two sources couldn't be read. */
export async function loadLayer(layer: MapLayer): Promise<{ items: MapItem[]; complete: boolean }> {
  if (layer === 'checkpoints' || layer === 'reports') {
    const result = await (layer === 'reports' ? reports() : checkpoints())
    return { items: result.ok ? result.value : [], complete: result.ok }
  }
  const { categories, osm } = PLACES[layer]
  const [own, places] = await Promise.all([partners(layer, categories), placesOf(osm)])
  const fromOsm = places.ok
    ? places.value.map((place): MapItem => ({
        key: `osm-${place.kind}-${place.id}`,
        layer,
        name: place.name,
        detail: null,
        source: 'osm',
        sponsored: false,
        point: place.point,
        to: placePath(place.kind, place.id),
      }))
    : []
  // Partners last, so they are drawn over the dots.
  return { items: [...fromOsm, ...(own.ok ? own.value : [])], complete: own.ok && places.ok }
}

/** A finger's reach: half of a 44 px target. */
export const TAP_PX = 22

/**
 * What a tap on the map means: the items within a finger's reach, nearest first, at most `limit`
 * (several places may share a spot at this zoom). `project` gives an item's place on the screen.
 */
export function tapped(
  items: MapItem[],
  tap: { x: number; y: number },
  project: (point: LngLat) => { x: number; y: number },
  limit = 4,
): MapItem[] {
  return items
    .map((item) => {
      const at = project(item.point)
      return { item, away: Math.hypot(at.x - tap.x, at.y - tap.y) }
    })
    .filter((one) => one.away <= TAP_PX)
    .sort((a, b) => a.away - b.away)
    .slice(0, limit)
    .map((one) => one.item)
}

const STORAGE_KEY = 'roadkin.mapLayers.2'
const FIRST: MapLayer[] = ['reports', 'garages', 'fuel', 'checkpoints']

/** The layers the rider left on, kept on this phone; the first time all but food and views. The
 * key is new with road reports, so they start on for everyone. */
export function rememberedLayers(): MapLayer[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (!Array.isArray(stored)) return FIRST
    return MAP_LAYERS.filter((layer) => stored.includes(layer))
  } catch {
    return FIRST
  }
}

export function rememberLayers(layers: MapLayer[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layers))
  } catch {
    // Private mode: they last as long as the screen.
  }
}
