import { describe, expect, it } from 'vitest'
import type { LngLat } from '../../map/mapStyle'
import { readGpx, routeKm, thin } from './gpx'

const gpx = (points: string) => `<?xml version="1.0"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>${points}</trkseg></trk></gpx>`

describe('a route from a GPX file (M9 task 3)', () => {
  it('reads track points, longitude first, without repeats', () => {
    const read = readGpx(
      gpx(
        '<trkpt lat="56.9" lon="24.1"/><trkpt lat="56.9" lon="24.1"/><trkpt lat="57.1" lon="24.2"/>',
      ),
    )
    expect(read).toEqual({
      ok: true,
      points: [
        [24.1, 56.9],
        [24.2, 57.1],
      ],
    })
  })

  it('reads route points when there is no track', () => {
    const read = readGpx(
      '<gpx><rte><rtept lat="56.9" lon="24.1"/><rtept lat="57.0" lon="24.2"/></rte></gpx>',
    )
    expect(read.ok && read.points).toEqual([
      [24.1, 56.9],
      [24.2, 57.0],
    ])
  })

  it.each([
    ['gpxUnreadable', '<gpx><trk>'],
    ['gpxEmpty', gpx('<trkpt lat="56.9" lon="24.1"/>')],
    ['gpxOutside', gpx('<trkpt lat="48.85" lon="2.35"/><trkpt lat="48.86" lon="2.36"/>')],
  ])('says what is wrong: %s', (error, text) => {
    expect(readGpx(text)).toEqual({ ok: false, error })
  })

  it('thins a straight line to its two ends, and keeps a bend', () => {
    const straight: LngLat[] = Array.from({ length: 50 }, (_, i) => [24 + i * 0.001, 57])
    expect(thin(straight, 5)).toEqual([straight[0], straight[49]])
    const bend: LngLat[] = [
      [24, 57],
      [24.01, 57],
      [24.01, 57.01],
    ]
    expect(thin(bend, 5)).toHaveLength(3)
  })

  it('measures a route in kilometres', () => {
    // 0.1° of latitude is about 11.1 km.
    expect(
      routeKm([
        [24, 57],
        [24, 57.1],
      ]),
    ).toBeCloseTo(11.1, 1)
  })
})
