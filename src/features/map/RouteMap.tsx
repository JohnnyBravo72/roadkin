import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MapCreditControl } from './mapCreditControl'
import { loadMapLibre, loadStyle } from './loadMapLibre'
import { type LngLat } from './mapStyle'
import { boundsOf } from './points'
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
 * A route on the map, and its checkpoints as numbered pins (M9 task 3, parts 3b and 3c), or the pins
 * alone for a quest without a route (never joined: they aren't the way to ride). Fitted to them,
 * north up, with OpenFreeMap's and OpenStreetMap's credit. Loaded only when shown.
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
        const bounds = boundsOf([...line, ...pins])
        if (cancelled || !container.current || !bounds) return
        const map = new lib.Map({
          container: container.current,
          style,
          bounds,
          fitBoundsOptions: { padding: 32, maxZoom: 14 },
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          locale: { 'Map.Title': label },
        })
        created = map
        map.touchZoomRotate.disableRotation()
        map.addControl(
          new MapCreditControl({ osm: t('map.credit.osm'), show: t('map.credit.show') }),
          'bottom-left',
        )
        const drawLine = () => {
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
        }
        map.on('load', () => {
          if (cancelled) return
          if (line.length > 1) drawLine()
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
