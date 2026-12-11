import { describe, expect, it } from 'vitest'
import i18n from '../../i18n'
import { NEAR_PHONE_M, STYLE_URL, isNearPhone, mapCredit, withCredit } from './mapStyle'

describe('the credit on every map', () => {
  it('names OpenFreeMap and OpenMapTiles and links "© OpenStreetMap contributors" to its copyright page', () => {
    const html = mapCredit('© OpenStreetMap contributors')
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const links = [...doc.querySelectorAll('a')].map((a) => [a.textContent, a.href])
    expect(links).toEqual([
      ['OpenFreeMap', 'https://openfreemap.org/'],
      ['© OpenMapTiles', 'https://www.openmaptiles.org/'],
      ['© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'],
    ])
  })

  it('says "© OpenStreetMap contributors" in every language, translated like Settings › About', () => {
    expect(i18n.getFixedT('en')('map.credit.osm')).toBe('© OpenStreetMap contributors')
    expect(i18n.getFixedT('lv')('map.credit.osm')).toBe('© OpenStreetMap līdzstrādnieki')
    expect(i18n.getFixedT('ru')('map.credit.osm')).toBe('© участники OpenStreetMap')
  })

  it('keeps a translation from turning into markup', () => {
    expect(mapCredit('<b>x</b> & "y"')).toContain('&lt;b&gt;x&lt;/b&gt; &amp; &quot;y&quot;')
  })

  it("replaces OpenFreeMap's own wording on the vector tiles, and leaves the relief alone", () => {
    const style = {
      version: 8,
      sources: {
        openmaptiles: {
          type: 'vector',
          url: 'https://tiles.openfreemap.org/planet',
          attribution: 'Data from OpenStreetMap',
        },
        ne2_shaded: { type: 'raster', tiles: ['https://example.test/{z}/{x}/{y}.png'] },
      },
      layers: [],
    }
    const credited = withCredit(style, 'CREDIT')
    expect(credited.sources.openmaptiles).toEqual({
      type: 'vector',
      url: 'https://tiles.openfreemap.org/planet',
      attribution: 'CREDIT',
    })
    expect(credited.sources.ne2_shaded).toBe(style.sources.ne2_shaded)
    expect(credited.layers).toBe(style.layers)
    // The style it was given is unchanged.
    expect(style.sources.openmaptiles.attribution).toBe('Data from OpenStreetMap')
  })

  it("uses OpenFreeMap's Liberty style: no key, no account", () => {
    expect(STYLE_URL).toBe('https://tiles.openfreemap.org/styles/liberty')
  })
})

describe('the "meet at a public place" hint', () => {
  const phone: [number, number] = [24.1052, 56.9496]
  // 0.001° of latitude is about 111 m.
  const north = (m: number): [number, number] => [phone[0], phone[1] + m / 111_195]

  it('shows for a pin within 300 m of the phone', () => {
    expect(NEAR_PHONE_M).toBe(300)
    expect(isNearPhone(phone, phone)).toBe(true)
    expect(isNearPhone(north(290), phone)).toBe(true)
  })

  it('does not show further away, or without a pin or a known position', () => {
    expect(isNearPhone(north(320), phone)).toBe(false)
    expect(isNearPhone(null, phone)).toBe(false)
    expect(isNearPhone(phone, null)).toBe(false)
  })
})
