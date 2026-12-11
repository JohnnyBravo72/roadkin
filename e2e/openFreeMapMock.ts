import type { BrowserContext } from '@playwright/test'

/**
 * OpenFreeMap answered inside the test (the map point picker, M5.1, and every screen that opens
 * it), so no test depends on its servers. The style carries OpenFreeMap's own wording, which the
 * app must replace with its credit.
 */
export const STYLE = {
  version: 8,
  sources: {
    openmaptiles: {
      type: 'vector',
      tiles: ['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf'],
      maxzoom: 14,
      attribution:
        '<a href="https://openfreemap.org">OpenFreeMap</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': 'rgb(230, 228, 224)' } },
    { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water' },
  ],
}

export async function fakeOpenFreeMap(context: BrowserContext, { styleFails = false } = {}) {
  await context.route('https://tiles.openfreemap.org/**', (route) => {
    const url = route.request().url()
    if (url.includes('/styles/')) {
      if (styleFails) return route.abort('internetdisconnected')
      return route.fulfill({ json: STYLE })
    }
    // An empty tile: nothing to draw.
    return route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: '' })
  })
}
