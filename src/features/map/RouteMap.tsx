import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MapCreditControl } from './mapCreditControl'
import { loadMapLibre, loadStyle, type MapLibre } from './loadMapLibre'
import type { Map as MapLibreMap } from './maplibre'
import type { LngLat } from './mapStyle'
import { boundsOf } from './points'
import './MapPicker.css'
import './RouteMap.css'

/** How a quest's stop stands for the rider (D90): done, the next one, or still left. */
export type PinState = 'done' | 'next' | 'left'

/** A checkpoint's pin: its number in a ring, in the checkpoints' order (M9 task 4). */
function numberedPin(number: number, state: PinState | undefined): HTMLElement {
  const pin = document.createElement('div')
  pin.className = `route-pin num${state ? ` is-${state}` : ''}`
  pin.textContent = String(number)
  return pin
}

/**
 * A route on the map, and its checkpoints as numbered pins (M9 task 3, parts 3b and 3c), or the pins
 * alone for a quest without a route (never joined: they aren't the way to ride). Fitted to them,
 * north up, with OpenFreeMap's and OpenStreetMap's credit. Loaded only when shown. With `states`,
 * done pins and the next one look different; with `onPick`, a tap on one still left picks it.
 */
export function RouteMap({
  line,
  pieces,
  pins = [],
  states,
  onPick,
  label,
}: {
  line: LngLat[]
  /** The line in pieces, with nothing drawn between them (a recorded ride's gaps, D93). */
  pieces?: LngLat[][]
  pins?: LngLat[]
  states?: PinState[]
  onPick?: (index: number) => void
  label: string
}) {
  const { t } = useTranslation()
  const container = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const map = useRef<{ lib: MapLibre; map: MapLibreMap } | null>(null)
  // The map is made again only when the route or its pins really change, not on every render.
  const shape = JSON.stringify({ line, pins, pieces })

  useEffect(() => {
    let cancelled = false
    let created: { remove: () => void } | null = null
    const { line, pins, pieces } = JSON.parse(shape) as {
      line: LngLat[]
      pins: LngLat[]
      pieces?: LngLat[][]
    }
    Promise.all([loadMapLibre(), loadStyle()])
      .then(([lib, style]) => {
        const bounds = boundsOf([...line, ...pins])
        if (cancelled || !container.current || !bounds) return
        const made = new lib.Map({
          container: container.current,
          style,
          bounds,
          // More at the bottom: the credit is there when the map opens.
          fitBoundsOptions: {
            padding: { top: 36, right: 32, bottom: 60, left: 32 },
            maxZoom: 14,
          },
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          locale: { 'Map.Title': label },
        })
        created = made
        made.touchZoomRotate.disableRotation()
        made.addControl(
          new MapCreditControl({ osm: t('map.credit.osm'), show: t('map.credit.show') }),
          'bottom-left',
        )
        const drawLine = () => {
          // Cyan, the design's colour for routes (tokens.css --visor), never written here.
          const color = getComputedStyle(container.current!).getPropertyValue('--visor').trim()
          made.addSource('route', {
            type: 'geojson',
            data: {
              type: 'Feature',
              properties: {},
              geometry: { type: 'MultiLineString', coordinates: pieces ?? [line] },
            },
          })
          made.addLayer({
            id: 'route',
            type: 'line',
            source: 'route',
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': color, 'line-width': 4 },
          })
        }
        made.on('load', () => {
          if (cancelled) return
          if (line.length > 1) drawLine()
          map.current = { lib, map: made }
          setStatus('ready')
        })
        made.on('error', (event) => {
          if (!cancelled && !('tile' in event))
            setStatus((last) => (last === 'ready' ? last : 'error'))
        })
      })
      .catch(() => {
        if (!cancelled) setStatus('error')
      })
    return () => {
      cancelled = true
      map.current = null
      setStatus('loading')
      created?.remove()
    }
  }, [shape, label, t])

  // The latest handler, without drawing the pins again.
  const pick = useRef(onPick)
  useEffect(() => {
    pick.current = onPick
  })
  const looks = JSON.stringify(states ?? null)
  const mayPick = onPick !== undefined
  useEffect(() => {
    const current = map.current
    if (status !== 'ready' || !current) return
    const { pins } = JSON.parse(shape) as { pins: LngLat[] }
    const states = JSON.parse(looks) as PinState[] | null
    const markers = pins.map((at, index) => {
      const number = index + 1
      const state = states?.[index]
      const pin = numberedPin(number, state)
      let element = pin
      if (mayPick && state === 'left') {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'map-mark route-mark'
        button.append(pin)
        button.addEventListener('click', () => pick.current?.(index))
        element = button
      } else {
        pin.setAttribute('role', 'img')
      }
      if (state === 'next') element.style.zIndex = '1'
      const marker = new current.lib.Marker({ element }).setLngLat(at).addTo(current.map)
      // After addTo, which gives every marker MapLibre's own label.
      element.setAttribute(
        'aria-label',
        state === undefined
          ? t('quests.pin', { number })
          : t(`quests.stop.pin.${element === pin ? state : 'pick'}`, { number }),
      )
      return marker
    })
    return () => markers.forEach((marker) => marker.remove())
  }, [status, shape, looks, mayPick, t])

  return (
    <div className="route-map">
      <div ref={container} className="route-map__canvas" aria-busy={status === 'loading'} />
      {status === 'error' ? <p className="profile-note">{t('map.error')}</p> : null}
    </div>
  )
}
