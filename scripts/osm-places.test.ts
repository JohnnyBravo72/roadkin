import { describe, expect, it } from 'vitest'
import { byKind, kindOf, placesFile, pointOf, readLines, toPlace } from './osm-places.ts'

const feature = (properties: Record<string, unknown>, geometry: unknown = point(24.1, 56.95)) => ({
  type: 'Feature' as const,
  geometry: geometry as { type: string; coordinates: unknown },
  properties,
})
const point = (lng: number, lat: number) => ({ type: 'Point', coordinates: [lng, lat] })

describe('OpenStreetMap places', () => {
  it('sorts objects into our kinds and leaves the rest out', () => {
    expect(kindOf({ amenity: 'fuel' })).toBe('fuel')
    expect(kindOf({ tourism: 'viewpoint' })).toBe('view')
    expect(kindOf({ amenity: 'cafe' })).toBe('eat')
    expect(kindOf({ tourism: 'guest_house' })).toBe('stay')
    expect(kindOf({ shop: 'motorcycle' })).toBe('shop')
    expect(kindOf({ shop: 'motorcycle', rental: 'yes' })).toBe('rent')
    expect(kindOf({ shop: 'motorcycle_repair' })).toBe('service')
    expect(kindOf({ amenity: 'motorcycle_rental' })).toBe('rent')
    expect(kindOf({ amenity: 'bench' })).toBeNull()
    expect(kindOf({ shop: 'bicycle' })).toBeNull()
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
    const place = toPlace(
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
  })

  it('leaves out a website that is not a web address', () => {
    const place = toPlace(
      feature({ amenity: 'fuel', name: 'Degviela', website: 'javascript:alert(1)' }),
    )
    expect(place?.properties.website).toBeUndefined()
  })

  it('keeps fuel stations and viewpoints without a name, but no nameless place to eat', () => {
    expect(toPlace(feature({ amenity: 'fuel', brand: 'Circle K' }))?.properties.name).toBe(
      'Circle K',
    )
    expect(toPlace(feature({ tourism: 'viewpoint' }))?.properties.name).toBeNull()
    expect(toPlace(feature({ amenity: 'restaurant' }))).toBeNull()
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
