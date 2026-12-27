import type { Category } from '../../lib/api/categories'
import type { PitstopPartner } from '../../lib/api/partners'
import type { OsmPlace, PlaceCounts } from '../../lib/api/places'
import type { LngLat } from '../map/mapStyle'
import { kmBetween } from '../quests/distance'

/** At most this many places in a list, nearest first (ARCHITECTURE.md, Pitstop). */
export const LIST_LIMIT = 50

export interface ServiceRow {
  category: Category
  source: 'partners' | 'osm'
  count: number
}

/**
 * The Services rows, in the admin's order (D86): a category's partners; without any, its
 * OpenStreetMap places; with neither, no row at all, never an empty or "Soon" one (D58).
 */
export function serviceRows(
  categories: Category[],
  partners: PitstopPartner[],
  counts: PlaceCounts | null,
): ServiceRow[] {
  return categories.flatMap((category): ServiceRow[] => {
    const own = partners.filter((partner) => partner.category === category.slug).length
    if (own > 0) return [{ category, source: 'partners', count: own }]
    const osm = category.osmKind && counts ? counts[category.osmKind] : 0
    return osm > 0 ? [{ category, source: 'osm', count: osm }] : []
  })
}

export interface Near<T> {
  item: T
  /** Kilometres from where the rider looks from; null without a point. */
  km: number | null
}

/** A partner's place nearest to `from` (its first place without a point). */
export function nearestPlace(partner: PitstopPartner, from: LngLat | null) {
  if (partner.places.length === 0) return null
  if (!from) return partner.places[0] ?? null
  const far = (place: PitstopPartner['places'][number]) => kmBetween(from, [place.lng, place.lat])
  return partner.places.reduce((best, place) => (far(place) < far(best) ? place : best))
}

/**
 * Nearest first from `from`, at most `limit`; without a point, by name. Worked out on the phone:
 * the point is never sent.
 */
export function nearestFirst<T>(
  items: T[],
  pointOf: (item: T) => LngLat | null,
  nameOf: (item: T) => string,
  from: LngLat | null,
  limit = LIST_LIMIT,
  language = 'en',
): Near<T>[] {
  const near = items.map((item) => {
    const point = pointOf(item)
    return { item, km: from && point ? kmBetween(from, point) : null }
  })
  const byName = (a: Near<T>, b: Near<T>) => nameOf(a.item).localeCompare(nameOf(b.item), language)
  near.sort((a, b) => {
    if (a.km === null || b.km === null) {
      if (a.km !== b.km) return a.km === null ? 1 : -1
      return byName(a, b)
    }
    return a.km - b.km || byName(a, b)
  })
  return near.slice(0, limit)
}

/**
 * Without a point to look from, a long OpenStreetMap list can't be "nearest first": the screen
 * asks for one instead of showing 50 places picked by name. Short ones are listed by name.
 */
export const needsPoint = (places: OsmPlace[], from: LngLat | null) =>
  !from && places.length > LIST_LIMIT

/** A number to call from a phone text: the first of several, with only digits and a leading +. */
export function telHref(phone: string): string | null {
  const first = phone.split(/[;,/]/)[0]?.trim() ?? ''
  const digits = first.replace(/(?!^\+)[^\d]/g, '')
  return digits.replace(/\D/g, '').length >= 6 ? `tel:${digits}` : null
}
