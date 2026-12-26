import { describe, expect, it } from 'vitest'
import {
  byKind,
  indexFile,
  kindsOf,
  namedOnly,
  once,
  placesFile,
  pointOf,
  readLines,
  toPlaces,
} from './osm-places.ts'

const feature = (properties: Record<string, unknown>, geometry: unknown = point(24.1, 56.95)) => ({
  type: 'Feature' as const,
  geometry: geometry as { type: string; coordinates: unknown },
  properties,
})
const point = (lng: number, lat: number) => ({ type: 'Point', coordinates: [lng, lat] })

describe('OpenStreetMap places', () => {
  it('sorts objects into our kinds and leaves the rest out', () => {
    expect(kindsOf({ amenity: 'fuel' })).toEqual(['fuel'])
    expect(kindsOf({ tourism: 'viewpoint' })).toEqual(['view'])
    expect(kindsOf({ amenity: 'cafe' })).toEqual(['eat'])
    expect(kindsOf({ tourism: 'guest_house' })).toEqual(['stay'])
    expect(kindsOf({ amenity: 'cafe', motorcycle: 'yes' })).toEqual(['eat'])
    expect(kindsOf({ shop: 'motorcycle' })).toEqual(['shop'])
    expect(kindsOf({ shop: 'motorcycle_repair' })).toEqual(['service'])
    expect(kindsOf({ amenity: 'motorcycle_rental' })).toEqual(['rent'])
    expect(kindsOf({ amenity: 'bench' })).toEqual([])
    expect(kindsOf({ shop: 'bicycle' })).toEqual([])
  })

  it('reads what a motorcycle shop says it does, in both tag schemes', () => {
    expect(kindsOf({ shop: 'motorcycle', 'service:motorcycle:repair': 'yes' })).toEqual([
      'shop',
      'service',
    ])
    expect(kindsOf({ shop: 'motorcycle', 'motorcycle:tyres': 'yes', rental: 'yes' })).toEqual([
      'shop',
      'service',
      'rent',
    ])
    expect(
      kindsOf({
        shop: 'motorcycle',
        'service:motorcycle:sales': 'no',
        'service:motorcycle:repair': 'yes',
      }),
    ).toEqual(['service'])
    expect(kindsOf({ shop: 'motorcycle', 'motorcycle:sales': 'no' })).toEqual(['shop'])
    expect(kindsOf({ shop: 'car', 'service:motorcycle:sales': 'yes' })).toEqual(['shop'])
  })

  it('counts car repair, tyre, parts and rental places only when marked for motorcycles', () => {
    expect(kindsOf({ shop: 'car_repair', motorcycle: 'yes' })).toEqual(['service'])
    expect(kindsOf({ shop: 'car_repair', 'service:vehicle:motorcycle': 'yes' })).toEqual([
      'service',
    ])
    expect(kindsOf({ shop: 'car_repair', 'motorcycle:repair': 'yes' })).toEqual(['service'])
    expect(kindsOf({ shop: 'tyres', tyres: 'car;motorcycle' })).toEqual(['service'])
    expect(kindsOf({ craft: 'motorcycle_repair' })).toEqual(['service'])
    expect(kindsOf({ shop: 'car_parts', motorcycle: 'yes' })).toEqual(['shop'])
    expect(kindsOf({ shop: 'clothes', clothes: 'motorcycle' })).toEqual(['shop'])
    expect(kindsOf({ amenity: 'car_rental', rental: 'car;motorcycle' })).toEqual(['rent'])
    expect(kindsOf({ shop: 'rental', 'service:motorcycle:rental': 'yes' })).toEqual(['rent'])
    expect(kindsOf({ shop: 'car_repair' })).toEqual([])
    expect(kindsOf({ shop: 'tyres', motorcycle: 'no' })).toEqual([])
    expect(kindsOf({ amenity: 'car_rental' })).toEqual([])
    expect(kindsOf({ shop: 'clothes' })).toEqual([])
  })

  it('counts, but leaves out, places that only have "moto" in their name', () => {
    expect(namedOnly(feature({ shop: 'car_repair', name: 'Motoserviss' }))).toBe(true)
    expect(namedOnly(feature({ shop: 'tyres', name: 'Auto-Moto riepas' }))).toBe(true)
    expect(namedOnly(feature({ shop: 'car_repair', name: 'Мото сервис' }))).toBe(true)
    expect(namedOnly(feature({ shop: 'car_repair', name: 'Baltic Motors' }))).toBe(false)
    expect(namedOnly(feature({ shop: 'car_repair', name: 'Моторный цех' }))).toBe(false)
    expect(namedOnly(feature({ shop: 'car_repair', name: 'Moto', motorcycle: 'yes' }))).toBe(false)
    expect(namedOnly(feature({ amenity: 'cafe', name: 'Moto kafejnīca' }))).toBe(false)
    expect(toPlaces(feature({ shop: 'car_repair', name: 'Motoserviss' }))).toEqual([])
  })

  it('gives every place one point: itself, or the middle of its outline', () => {
    expect(pointOf(point(24.1234567, 56.9876543))).toEqual([24.123457, 56.987654])
    const square = {
      type: 'Polygon',
      coordinates: [
        [
          [24, 56],
          [24.2, 56],
          [24.2, 56.2],
          [24, 56.2],
        ],
      ],
    }
    expect(pointOf(square)).toEqual([24.1, 56.1])
    expect(pointOf(null)).toBeNull()
  })

  it('keeps the name, the kind, the point and how to reach it, and nothing else', () => {
    const [place, ...rest] = toPlaces(
      feature({
        '@type': 'node',
        '@id': 42,
        amenity: 'cafe',
        name: ' Kafejnīca ',
        phone: '+371 2000 0000',
        website: 'https://example.lv',
        opening_hours: 'Mo-Su 09:00-21:00',
        'addr:street': 'Brīvības iela',
        operator: 'SIA Piemērs',
      }),
    )
    expect(place).toEqual({
      type: 'Feature',
      id: 'n42',
      geometry: { type: 'Point', coordinates: [24.1, 56.95] },
      properties: {
        kind: 'eat',
        name: 'Kafejnīca',
        phone: '+371 2000 0000',
        website: 'https://example.lv',
        opening_hours: 'Mo-Su 09:00-21:00',
      },
    })
    expect(rest).toEqual([])
  })

  it('puts a place with two kinds in both files, the same place in each', () => {
    const places = toPlaces(
      feature({
        '@type': 'way',
        '@id': 9,
        shop: 'motorcycle',
        'service:motorcycle:repair': 'yes',
        name: 'Motocentrs',
        phone: '+371 2000 0001',
      }),
    )
    expect(places.map((p) => p.properties.kind)).toEqual(['shop', 'service'])
    expect(places.map((p) => p.id)).toEqual(['w9', 'w9'])
    expect(places[1]?.properties).toEqual({
      kind: 'service',
      name: 'Motocentrs',
      phone: '+371 2000 0001',
    })
  })

  it('leaves out a website that is not a web address', () => {
    const [place] = toPlaces(
      feature({ amenity: 'fuel', name: 'Degviela', website: 'javascript:alert(1)' }),
    )
    expect(place?.properties.website).toBeUndefined()
  })

  it('keeps fuel stations and viewpoints without a name, but no nameless place to eat', () => {
    expect(toPlaces(feature({ amenity: 'fuel', brand: 'Circle K' }))[0]?.properties.name).toBe(
      'Circle K',
    )
    expect(toPlaces(feature({ tourism: 'viewpoint' }))[0]?.properties.name).toBeNull()
    expect(toPlaces(feature({ amenity: 'restaurant' }))).toEqual([])
    expect(toPlaces(feature({ shop: 'motorcycle' }))).toEqual([])
  })

  it('reads GeoJSON lines with or without record separators, once per object, sorted', () => {
    const lines = [
      `\u001e${JSON.stringify(feature({ '@type': 'way', '@id': 7, amenity: 'fuel', name: 'B' }))}`,
      JSON.stringify(feature({ '@type': 'node', '@id': 3, amenity: 'fuel', name: 'A' })),
      JSON.stringify(feature({ '@type': 'node', '@id': 3, amenity: 'fuel', name: 'A' })),
      '',
    ].join('\n')
    const kinds = byKind(readLines(lines))
    expect(kinds.fuel.map((p) => p.id)).toEqual(['n3', 'w7'])
    expect(kinds.eat).toEqual([])
  })

  it('counts an object written twice (as a line and an area) once', () => {
    const twice = [
      feature({ '@type': 'way', '@id': 5, shop: 'motorcycle', name: 'A' }),
      feature({ '@type': 'way', '@id': 5, shop: 'motorcycle', name: 'A' }),
      feature({ '@type': 'node', '@id': 5, shop: 'motorcycle', name: 'B' }),
    ]
    expect(once(twice)).toHaveLength(2)
  })

  it('counts each file in index.json, with the same attribution', () => {
    const kinds = byKind([
      feature({ '@id': 1, amenity: 'fuel', name: 'A' }),
      feature({ '@id': 2, shop: 'motorcycle', 'service:motorcycle:repair': 'yes', name: 'B' }),
    ])
    expect(indexFile(kinds, '2026-12-26')).toEqual({
      attribution: '© OpenStreetMap contributors',
      copyright: 'https://www.openstreetmap.org/copyright',
      license: expect.stringContaining('ODbL'),
      generated: '2026-12-26',
      counts: { fuel: 1, view: 0, eat: 0, stay: 0, shop: 1, service: 1, rent: 0 },
    })
  })

  it("says the files' licence and attribution", () => {
    expect(placesFile([], '2026-12-25')).toMatchObject({
      type: 'FeatureCollection',
      attribution: '© OpenStreetMap contributors',
      license: expect.stringContaining('ODbL'),
      generated: '2026-12-25',
      features: [],
    })
  })
})
