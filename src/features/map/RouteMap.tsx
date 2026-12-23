import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { loadMapLibre, loadStyle } from './loadMapLibre'
import { mapCredit, withCredit, type LngLat } from './mapStyle'
import './RouteMap.css'

/** A checkpoint's pin: its number in a ring, in the checkpoints' order (M9 task 4). */
function numberedPin(number: number, label: string): HTMLElement {
  const element = document.createElement('div')
  element.className = 'route-pin num'
  element.textContent = String(number)
  element.setAttribute('aria-label', label)
  return element
}

/**
 * A route on the map, and its checkpoints as numbered pins (M9 task 3, parts 3b and 3c): fitted to the
 * route, north up, with OpenFreeMap's and OpenStreetMap's credit. Loaded only when shown.
 */
export function RouteMap({
  line,
  pins = [],
  label,
}: {
  line: LngLat[]
  pins?: LngLat[]
  label: string
}) {
  const { t } = useTranslation()
  const container = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  // The map is made again only when the route or its pins really change, not on every render.
  const shape = JSON.stringify({ line, pins })

  useEffect(() => {
    let cancelled = false
    let created: { remove: () => void } | null = null
    const { line, pins } = JSON.parse(shape) as { line: LngLat[]; pins: LngLat[] }
    Promise.all([loadMapLibre(), loadStyle()])
      .then(([lib, style]) => {
        if (cancelled || !container.current || line.length < 2) return
        const map = new lib.Map({
          container: container.current,
          style: withCredit(style, mapCredit(t('map.credit.osm'))),
          bounds: [
            [Math.min(...line.map((p) => p[0])), Math.min(...line.map((p) => p[1]))],
            [Math.max(...line.map((p) => p[0])), Math.max(...line.map((p) => p[1]))],
          ],
          fitBoundsOptions: { padding: 32 },
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          locale: { 'Map.Title': label },
        })
        created = map
        map.touchZoomRotate.disableRotation()
        map.addControl(new lib.AttributionControl({ compact: false }), 'bottom-left')
        map.on('load', () => {
          if (cancelled) return
          // Cyan, the design's colour for routes (tokens.css --visor), never written here.
          const color = getComputedStyle(container.current!).getPropertyValue('--visor').trim()
          map.addSource('route', {
            type: 'geojson',
            data: {
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates: line },
            },
          })
          map.addLayer({
            id: 'route',
            type: 'line',
            source: 'route',
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': color, 'line-width': 4 },
          })
          pins.forEach((pin, index) =>
            new lib.Marker({
              element: numberedPin(index + 1, t('quests.pin', { number: index + 1 })),
            })
              .setLngLat(pin)
              .addTo(map),
          )
          setStatus('ready')
        })
        map.on('error', (event) => {
          if (!cancelled && !('tile' in event))
            setStatus((last) => (last === 'ready' ? last : 'error'))
        })
      })
      .catch(() => {
        if (!cancelled) setStatus('error')
      })
    return () => {
      cancelled = true
      created?.remove()
    }
  }, [shape, label, t])

  return (
    <div className="route-map">
      <div ref={container} className="route-map__canvas" aria-busy={status === 'loading'} />
      {status === 'error' ? <p className="profile-note">{t('map.error')}</p> : null}
    </div>
  )
}
