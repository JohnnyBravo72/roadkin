import { afterEach, describe, expect, it } from 'vitest'
import { gpxFileName, routeGpx, routeLink, takeRouteLinkFromAddress } from './routeFiles'

const ID = '0f8e2c4a-6b1d-4e3f-9a7c-5d2b8e1f4a6c'

describe('routeGpx', () => {
  it('is one track with the name and every point, latitude first as GPX has it', () => {
    const gpx = routeGpx('Coast & castles', [
      [24.105, 56.949],
      [24.2, 57.1],
    ])
    const doc = new DOMParser().parseFromString(gpx, 'application/xml')
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0)
    expect(doc.querySelector('trk > name')?.textContent).toBe('Coast & castles')
    const points = Array.from(doc.getElementsByTagName('trkpt')).map((p) => [
      p.getAttribute('lat'),
      p.getAttribute('lon'),
    ])
    expect(points).toEqual([
      ['56.949000', '24.105000'],
      ['57.100000', '24.200000'],
    ])
    // Nothing but the route: no time, no elevation, no rider.
    expect(gpx).not.toMatch(/<time|<ele|author/)
  })
})

describe('gpxFileName', () => {
  it('writes the name in plain letters', () => {
    expect(gpxFileName('Piekraste uz ziemeļiem no Rīgas')).toBe(
      'roadkin-piekraste-uz-ziemeliem-no-rigas.gpx',
    )
  })

  it('falls back to "route" when no plain letter is left', () => {
    expect(gpxFileName('Побережье')).toBe('roadkin-route.gpx')
  })
})

describe('route links', () => {
  afterEach(() => window.history.replaceState(null, '', '/'))

  it("is the app's root with the route", () => {
    expect(routeLink(ID, 'https://johnnybravo72.github.io/roadkin/')).toBe(
      `https://johnnybravo72.github.io/roadkin/?route=${ID}`,
    )
  })

  it("opens the route's page and leaves the rest of the address", () => {
    window.history.replaceState(null, '', `/roadkin/?route=${ID.toUpperCase()}&from=chat#top`)
    expect(takeRouteLinkFromAddress('/roadkin/')).toBe(true)
    expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe(
      `/roadkin/routes/${ID}?from=chat#top`,
    )
  })

  it('drops anything that is not a route id', () => {
    window.history.replaceState(null, '', '/roadkin/?route=1%3B%20drop&x=1')
    expect(takeRouteLinkFromAddress('/roadkin/')).toBe(false)
    expect(`${window.location.pathname}${window.location.search}`).toBe('/roadkin/?x=1')
  })

  it('does nothing without one', () => {
    window.history.replaceState(null, '', '/roadkin/ride')
    expect(takeRouteLinkFromAddress('/roadkin/')).toBe(false)
    expect(window.location.pathname).toBe('/roadkin/ride')
  })
})
