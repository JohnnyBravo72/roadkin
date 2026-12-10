import { describe, expect, it } from 'vitest'
import { parseGpx } from './gpx.ts'

// A made-up track: never a real ride in the repo (CLAUDE.md).
const GPX = `<?xml version="1.0"?>
<gpx version="1.1" creator="test"><trk><trkseg>
  <trkpt lat="56.9500" lon="24.1000"><ele>10</ele><time>2026-06-01T10:00:00Z</time></trkpt>
  <trkpt lon='24.1000' lat='56.9510'>
    <time>2026-06-01T10:00:05Z</time>
  </trkpt>
  <trkpt lat="56.9520" lon="24.1000"><ele>12</ele></trkpt>
  <trkpt lat="56.9530" lon="24.1000"/>
  <trkpt lat="x" lon="24.1"><time>2026-06-01T10:00:15Z</time></trkpt>
</trkseg></trk></gpx>`

describe('parseGpx', () => {
  it('reads timed track points in either attribute order, and counts those without a time', () => {
    const { fixes, withoutTime } = parseGpx(GPX)
    expect(fixes).toEqual([
      { t: Date.parse('2026-06-01T10:00:00Z'), lat: 56.95, lon: 24.1, acc: 5 },
      { t: Date.parse('2026-06-01T10:00:05Z'), lat: 56.951, lon: 24.1, acc: 5 },
    ])
    expect(withoutTime).toBe(2)
  })
})
