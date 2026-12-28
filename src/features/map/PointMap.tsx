import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MapCreditControl } from './mapCreditControl'
import { loadMapLibre, loadStyle } from './loadMapLibre'
import { type LngLat } from './mapStyle'
import './MapPicker.css'
import './RouteMap.css'

/** The pin: the map picker's orange teardrop, its tip on the point. */
function pinElement(): HTMLElement {
  const element = document.createElement('div')
  element.className = 'map-pin map-pin--still'
  element.innerHTML = '<span class="map-pin__head"></span>'
  return element
}

/**
 * One point on a still map (M9b task 2): a pin's preview before it is sent. North up, with
 * OpenFreeMap's and OpenStreetMap's credit; loaded only when shown, and nothing is sent anywhere
 * but the map's own tiles.
 */
export function PointMap({ point, label }: { point: LngLat; label: string }) {
  const { t } = useTranslation()
  const container = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [lng, lat] = point

  useEffect(() => {
    let cancelled = false
    let created: { remove: () => void } | null = null
    Promise.all([loadMapLibre(), loadStyle()])
      .then(([lib, style]) => {
        if (cancelled || !container.current) return
        const map = new lib.Map({
          container: container.current,
          style,
          center: [lng, lat],
          zoom: 15,
          interactive: false,
          attributionControl: false,
          locale: { 'Map.Title': label },
        })
        created = map
        map.addControl(
          new MapCreditControl({ osm: t('map.credit.osm'), show: t('map.credit.show') }),
          'bottom-left',
        )
        new lib.Marker({ element: pinElement(), anchor: 'bottom' }).setLngLat([lng, lat]).addTo(map)
        map.on('load', () => {
          if (!cancelled) setStatus('ready')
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
  }, [lng, lat, label, t])

  return (
    <div className="route-map">
      <div ref={container} className="route-map__canvas" aria-busy={status === 'loading'} />
      {status === 'error' ? <p className="profile-note">{t('map.error')}</p> : null}
    </div>
  )
}
