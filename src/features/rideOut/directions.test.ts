import { describe, expect, it } from 'vitest'
import { directionsUrl, mapsAppFor } from './directions'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
const IPAD_DESKTOP =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15'
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

describe('Directions to the meeting point', () => {
  it("opens the phone's own maps app", () => {
    expect(mapsAppFor(IPHONE)).toBe('apple')
    // An iPad asks for desktop pages and says it is a Mac; its touch screen gives it away.
    expect(mapsAppFor(IPAD_DESKTOP, 5)).toBe('apple')
    expect(mapsAppFor(IPAD_DESKTOP, 0)).toBe('web')
    expect(mapsAppFor(ANDROID)).toBe('geo')
    expect(mapsAppFor(WINDOWS)).toBe('web')
  })

  it('gives each app the point, by road, with its name', () => {
    const point: [number, number] = [24.2853, 56.9365]
    expect(directionsUrl(point, 'Ulbroka fuel', 'apple')).toBe(
      'https://maps.apple.com/?daddr=56.936500,24.285300&q=Ulbroka%20fuel&dirflg=d',
    )
    expect(directionsUrl(point, 'Ulbroka fuel', 'geo')).toBe(
      'geo:56.936500,24.285300?q=56.936500,24.285300(Ulbroka%20fuel)',
    )
    expect(directionsUrl(point, 'Ulbroka fuel', 'web')).toBe(
      'https://www.openstreetmap.org/directions?route=%3B56.936500%2C24.285300#map=15/56.936500/24.285300',
    )
  })

  it("keeps a name's brackets from ending Android's label early", () => {
    expect(directionsUrl([24.1, 56.9], 'Circle K (Ulbroka)', 'geo')).toBe(
      'geo:56.900000,24.100000?q=56.900000,24.100000(Circle%20K%20Ulbroka)',
    )
    expect(directionsUrl([24.1, 56.9], '()', 'geo')).toBe(
      'geo:56.900000,24.100000?q=56.900000,24.100000',
    )
  })
})
