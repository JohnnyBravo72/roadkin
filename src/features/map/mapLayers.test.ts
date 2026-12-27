import { afterEach, describe, expect, it } from 'vitest'
import { rememberedLayers, rememberLayers, tapped, type MapItem } from './mapLayers'

const item = (key: string, x: number, y: number): MapItem => ({
  key,
  layer: 'fuel',
  name: key,
  detail: null,
  source: 'osm',
  sponsored: false,
  point: [x, y],
  to: '/',
})
const project = ([x, y]: [number, number]) => ({ x, y })

describe('tapped', () => {
  it('finds what is within a finger of the tap, nearest first', () => {
    const items = [item('far', 60, 0), item('edge', 22, 0), item('near', 3, 4)]
    expect(tapped(items, { x: 0, y: 0 }, project).map((i) => i.key)).toEqual(['near', 'edge'])
    expect(tapped(items, { x: 200, y: 0 }, project)).toEqual([])
  })

  it('shows at most four of a crowd', () => {
    const crowd = Array.from({ length: 9 }, (_, i) => item(String(i), i, 0))
    expect(tapped(crowd, { x: 0, y: 0 }, project).map((i) => i.key)).toEqual(['0', '1', '2', '3'])
  })
})

describe('remembered layers', () => {
  afterEach(() => localStorage.clear())

  it('start with road reports, garages, fuel and checkpoints, then are what the rider left on', () => {
    expect(rememberedLayers()).toEqual(['reports', 'garages', 'fuel', 'checkpoints'])
    rememberLayers([])
    expect(rememberedLayers()).toEqual([])
    rememberLayers(['views', 'food'])
    expect(rememberedLayers()).toEqual(['food', 'views'])
  })

  it('ignore what they do not know', () => {
    localStorage.setItem('roadkin.mapLayers.2', '["radar", "fuel"]')
    expect(rememberedLayers()).toEqual(['fuel'])
    localStorage.setItem('roadkin.mapLayers.2', '{')
    expect(rememberedLayers()).toEqual(['reports', 'garages', 'fuel', 'checkpoints'])
  })
})
