import { describe, expect, it } from 'vitest'
import { startsAwayFromEdges, startsOnSideways, swipeTo, tabIndex, TAB_ORDER } from './tabSwipe'

describe('swiping between the main tabs (F9, D84)', () => {
  it('follows the tab bar, never round the ends', () => {
    expect(TAB_ORDER).toEqual(['/', '/quest', '/ride', '/map', '/pitstop'])
    expect(swipeTo('/', -80, 0)).toBe('/quest')
    expect(swipeTo('/quest/', -80, 10)).toBe('/ride')
    expect(swipeTo('/ride', 80, 0)).toBe('/quest')
    expect(swipeTo('/pitstop', -80, 0)).toBeNull()
    expect(swipeTo('/', 80, 0)).toBeNull()
  })

  it('takes only a clear sideways swipe of about 60 px', () => {
    expect(swipeTo('/', -59, 0)).toBeNull()
    expect(swipeTo('/', -60, 0)).toBe('/quest')
    // More up or down than half of it sideways: a scroll, not a swipe.
    expect(swipeTo('/', -100, 51)).toBeNull()
    expect(swipeTo('/', -100, 50)).toBe('/quest')
  })

  it('only on the five main tabs, never on inner pages', () => {
    for (const page of ['/quests/q1', '/quest/challenges', '/settings', '/chat/c1', '/garage/b1']) {
      expect(tabIndex(page)).toBe(-1)
      expect(swipeTo(page, -100, 0)).toBeNull()
    }
  })

  it("leaves the screen's edges to the phone's back gesture", () => {
    expect(startsAwayFromEdges(19, 390)).toBe(false)
    expect(startsAwayFromEdges(20, 390)).toBe(true)
    expect(startsAwayFromEdges(371, 390)).toBe(false)
  })

  it('leaves what moves sideways by itself alone: chips, sliders, the map, fields', () => {
    const root = document.createElement('div')
    root.innerHTML = `
      <div class="chips"><button id="chip">Short</button></div>
      <input id="slider" type="range">
      <div class="maplibregl-map"><canvas id="map"></canvas></div>
      <div data-no-tab-swipe><img id="photo"></div>
      <p id="text">Plain text</p>`
    document.body.append(root)
    for (const id of ['chip', 'slider', 'map', 'photo']) {
      expect(startsOnSideways(root.querySelector(`#${id}`), root)).toBe(true)
    }
    expect(startsOnSideways(root.querySelector('#text'), root)).toBe(false)
    root.remove()
  })
})
