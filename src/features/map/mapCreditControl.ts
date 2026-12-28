import type { IControl, Map as MapLibreMap } from 'maplibre-gl'
import { mapCredit } from './mapStyle'

/** How long the full credit stays in view before it folds (OpenStreetMap's guidelines: 5 s). */
export const CREDIT_MS = 5000

/**
 * The credit on every map, in place of MapLibre's own control: in full when the map opens, then
 * folded into an (i) button once it has been in view for 5 seconds, or as soon as the rider
 * touches the map. (i) shows it again until the map is touched. These are the conditions of
 * OpenStreetMap's attribution guidelines; the time only counts once the map is drawn and the
 * credit is on screen, so a map further down a page doesn't fold it unseen.
 */
export class MapCreditControl implements IControl {
  private readonly texts: { osm: string; show: string }
  private readonly element = document.createElement('div')
  private readonly credit = document.createElement('div')
  private readonly button = document.createElement('button')
  private map: MapLibreMap | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private observer: IntersectionObserver | null = null

  constructor(texts: { osm: string; show: string }) {
    this.texts = texts
  }

  onAdd(map: MapLibreMap): HTMLElement {
    this.map = map
    this.element.className = 'maplibregl-ctrl map-credit'
    this.credit.className = 'map-credit__text'
    this.credit.innerHTML = mapCredit(this.texts.osm)
    this.button.type = 'button'
    this.button.className = 'map-credit__button'
    this.button.setAttribute('aria-label', this.texts.show)
    this.button.innerHTML = '<span aria-hidden="true">i</span>'
    this.button.hidden = true
    this.button.addEventListener('click', this.unfold)
    this.element.append(this.credit, this.button)
    map.on('load', this.start)
    return this.element
  }

  onRemove(): void {
    clearTimeout(this.timer)
    this.observer?.disconnect()
    this.map?.off('load', this.start)
    const canvas = this.map?.getCanvasContainer()
    for (const type of ['pointerdown', 'wheel', 'keydown']) {
      canvas?.removeEventListener(type, this.fold)
    }
    this.element.remove()
    this.map = null
  }

  private readonly start = () => {
    const canvas = this.map?.getCanvasContainer()
    for (const type of ['pointerdown', 'wheel', 'keydown']) {
      canvas?.addEventListener(type, this.fold, { passive: true })
    }
    this.observer = new IntersectionObserver((entries) => {
      clearTimeout(this.timer)
      if (entries.at(-1)?.isIntersecting) this.timer = setTimeout(this.foldByItself, CREDIT_MS)
    })
    this.observer.observe(this.credit)
  }

  /** Not while the keyboard is on one of its links: the focus would be lost. */
  private readonly foldByItself = () => {
    if (!this.credit.contains(document.activeElement)) this.fold()
  }

  private readonly fold = () => {
    clearTimeout(this.timer)
    this.observer?.disconnect()
    this.credit.hidden = true
    this.button.hidden = false
  }

  private readonly unfold = () => {
    this.credit.hidden = false
    this.button.hidden = true
    this.credit.querySelector('a')?.focus({ preventScroll: true })
  }
}
