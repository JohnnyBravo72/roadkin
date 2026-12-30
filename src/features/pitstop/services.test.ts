import { describe, expect, it } from 'vitest'
import type { Category } from '../../lib/api/categories'
import type { PitstopPartner } from '../../lib/api/partners'
import type { OsmPlace, PlaceCounts } from '../../lib/api/places'
import { nearestFirst, nearestPlace, needsPoint, serviceRows, telHref } from './services'

const partner = (
  id: string,
  category: PitstopPartner['category'],
  places: [number, number][] = [],
) =>
  ({
    id,
    category,
    name: id,
    description: {},
    website: null,
    phone: null,
    email: null,
    languages: [],
    status: 'published',
    logoPath: null,
    coverPath: null,
    photoPaths: [],
    sponsored: false,
    testersOnly: false,
    updatedAt: '2026-12-26T10:00:00Z',
    places: places.map(([lng, lat], i) => ({
      id: `${id}-${i}`,
      partnerId: id,
      name: {},
      address: 'Iela 1',
      lat,
      lng,
      openingHours: null,
    })),
  }) satisfies PitstopPartner

const category = (slug: string, osmKind: Category['osmKind'] = null): Category => ({
  slug,
  name: { en: slug },
  icon: 'moto',
  coverPath: null,
  position: 1,
  hidden: false,
  osmKind,
})
const eat = category('eat', 'eat')
const stay = category('stay', 'stay')
const school = category('school')
const rent = category('rent', 'rent')
const tow = category('tow')

const counts: PlaceCounts = {
  fuel: 620,
  view: 527,
  eat: 2176,
  stay: 1010,
  shop: 26,
  service: 3,
  rent: 0,
}

describe('Pitstop Services', () => {
  it("lists a category's partners; without any, its OpenStreetMap places; with neither, nothing", () => {
    const rows = serviceRows(
      // The admin's order, not the code's.
      [tow, eat, stay, school, rent],
      [partner('a', 'stay'), partner('b', 'stay'), partner('c', 'tow')],
      counts,
    )
    expect(rows).toEqual([
      { category: tow, source: 'partners', count: 1 },
      { category: eat, source: 'osm', count: 2176 },
      { category: stay, source: 'partners', count: 2 },
    ])
  })

  it('without the counts, lists only the categories with partners', () => {
    expect(serviceRows([eat, school], [partner('a', 'school')], null)).toEqual([
      { category: school, source: 'partners', count: 1 },
    ])
  })

  it('sorts nearest first from a point, at most the limit, ties by name', () => {
    const riga: [number, number] = [24.1, 56.95]
    const items = [
      { name: 'Far', at: [26.5, 56.5] as [number, number] },
      { name: 'Near B', at: [24.11, 56.95] as [number, number] },
      { name: 'Near A', at: [24.11, 56.95] as [number, number] },
      { name: 'Nowhere', at: null },
    ]
    const near = nearestFirst(
      items,
      (i) => i.at,
      (i) => i.name,
      riga,
      3,
    )
    expect(near.map((n) => n.item.name)).toEqual(['Near A', 'Near B', 'Far'])
    expect(near[0]?.km).toBeCloseTo(0.61, 1)
  })

  it('sorts by name without a point', () => {
    const items = [{ name: 'Ēdnīca' }, { name: 'Bārs' }, { name: 'Aka' }]
    const near = nearestFirst(
      items,
      () => null,
      (i) => i.name,
      null,
      50,
      'lv',
    )
    expect(near.map((n) => n.item.name)).toEqual(['Aka', 'Bārs', 'Ēdnīca'])
    expect(near.every((n) => n.km === null)).toBe(true)
  })

  it('measures a partner from its nearest place', () => {
    const two = partner('a', 'service', [
      [26.5, 56.5],
      [24.11, 56.95],
    ])
    expect(nearestPlace(two, [24.1, 56.95])?.id).toBe('a-1')
    expect(nearestPlace(two, null)?.id).toBe('a-0')
    expect(nearestPlace(partner('b', 'service'), null)).toBeNull()
  })

  it('asks for a point before listing a long OpenStreetMap list', () => {
    const place = (i: number): OsmPlace => ({
      id: `n${i}`,
      kind: 'eat',
      name: `P${i}`,
      point: [24, 57],
      phone: null,
      website: null,
      openingHours: null,
    })
    const many = Array.from({ length: 51 }, (_, i) => place(i))
    expect(needsPoint(many, null)).toBe(true)
    expect(needsPoint(many, [24, 57])).toBe(false)
    expect(needsPoint(many.slice(0, 50), null)).toBe(false)
  })

  it('calls the first number, digits only', () => {
    expect(telHref('+371 2000 0000')).toBe('tel:+37120000000')
    expect(telHref('+371 6700 0000; +371 2900 0000')).toBe('tel:+37167000000')
    expect(telHref('67-000-000')).toBe('tel:67000000')
    expect(telHref('call us')).toBeNull()
  })
})
