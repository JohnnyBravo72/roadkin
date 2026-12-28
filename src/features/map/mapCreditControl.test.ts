import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { CREDIT_MS, MapCreditControl } from './mapCreditControl'

let seen: (inView: boolean) => void = () => {}

function open() {
  const canvas = document.createElement('div')
  let load = () => {}
  const map = {
    on: (_: string, run: () => void) => (load = run),
    off: () => {},
    getCanvasContainer: () => canvas,
  } as unknown as MapLibreMap
  const control = new MapCreditControl({ osm: '© OpenStreetMap contributors', show: 'Show' })
  const element = control.onAdd(map)
  document.body.append(element)
  const text = element.querySelector<HTMLElement>('.map-credit__text')!
  return { canvas, control, element, text, load: () => load() }
}

describe('the map credit', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(run: (entries: { isIntersecting: boolean }[]) => void) {
          seen = (isIntersecting) => run([{ isIntersecting }])
        }
        observe() {}
        disconnect() {}
      },
    )
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    document.body.replaceChildren()
  })

  it('folds after 5 seconds in view, counted from when the map is drawn', () => {
    const { text, load } = open()
    vi.advanceTimersByTime(CREDIT_MS * 2)
    expect(text.hidden).toBe(false)
    load()
    seen(false)
    vi.advanceTimersByTime(CREDIT_MS * 2)
    expect(text.hidden).toBe(false)
    seen(true)
    vi.advanceTimersByTime(CREDIT_MS - 1)
    expect(text.hidden).toBe(false)
    vi.advanceTimersByTime(1)
    expect(text.hidden).toBe(true)
  })

  it('folds when the map is touched, and (i) shows it until the next touch', () => {
    const { canvas, element, text, load } = open()
    load()
    seen(true)
    canvas.dispatchEvent(new Event('pointerdown'))
    expect(text.hidden).toBe(true)
    element.querySelector('button')!.click()
    expect(text.hidden).toBe(false)
    vi.advanceTimersByTime(CREDIT_MS * 2)
    expect(text.hidden).toBe(false)
    canvas.dispatchEvent(new Event('wheel'))
    expect(text.hidden).toBe(true)
  })

  it('leaves nothing running once the map is gone', () => {
    const { control, load, text } = open()
    load()
    seen(true)
    control.onRemove()
    expect(vi.getTimerCount()).toBe(0)
    expect(text.isConnected).toBe(false)
  })
})
