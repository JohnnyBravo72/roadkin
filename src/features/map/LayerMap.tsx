import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { ago } from './ago'
import { MapCreditControl } from './mapCreditControl'
import { loadMapLibre, loadStyle, type MapLibre } from './loadMapLibre'
import { tapped, type MapItem } from './mapLayers'
import type { GeoJSONSource, Map as MapLibreMap } from './maplibre'
import { LATVIA_VIEW, type LngLat } from './mapStyle'
import { usePhonePosition } from './usePhonePosition'

const ITEMS = 'map-items'
const PHONE = 'phone-position'

/** Where the map was left, while the app is open: coming Back from a place finds it again. */
let lastView: { center: LngLat; zoom: number } | null = null

const collection = (items: MapItem[]) => ({
  type: 'FeatureCollection' as const,
  // Road reports are pins of their own.
  features: items
    .filter((item) => !item.report)
    .map((item) => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: item.point },
      properties: { layer: item.layer, big: item.source !== 'osm' },
    })),
})

/**
 * The Map tab's map (M12 task 5): the shown layers' items as dots, larger for partners and
 * checkpoints; a tap answers with what is within a finger of it. The rider's own place is a dot on
 * this screen only, never sent (D44).
 */
export function LayerMap({
  items,
  onTap,
}: {
  items: MapItem[]
  onTap: (found: MapItem[]) => void
}) {
  const { t, i18n } = useTranslation()
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibreMap | null>(null)
  const library = useRef<MapLibre | null>(null)
  const moved = useRef(lastView !== null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const { phone, problem, locate } = usePhonePosition()
  // The map's click handler is set once; it calls what this render says.
  const tap = useRef<(at: { x: number; y: number }) => void>(() => {})
  useEffect(() => {
    tap.current = (at) => {
      const current = map.current
      if (current) onTap(tapped(items, at, (point) => current.project(point)))
    }
  })

  useEffect(() => {
    let cancelled = false
    let loaded = false
    let created: MapLibreMap | null = null
    Promise.all([loadMapLibre(), loadStyle()])
      .then(([lib, style]) => {
        if (cancelled || !container.current) return
        const map_ = new lib.Map({
          container: container.current,
          style,
          ...(lastView ?? LATVIA_VIEW),
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          locale: { 'Map.Title': t('map.label') },
        })
        created = map_
        map_.touchZoomRotate.disableRotation()
        map_.addControl(
          new MapCreditControl({ osm: t('map.credit.osm'), show: t('map.credit.show') }),
          'bottom-left',
        )
        map_.on('load', () => {
          if (cancelled) return
          loaded = true
          const token = (name: string) =>
            getComputedStyle(document.documentElement).getPropertyValue(name).trim()
          const empty = collection([])
          map_.addSource(ITEMS, { type: 'geojson', data: empty })
          map_.addSource(PHONE, { type: 'geojson', data: empty })
          const size = (small: number, large: number) => ['case', ['get', 'big'], large, small]
          map_.addLayer({
            id: ITEMS,
            type: 'circle',
            source: ITEMS,
            paint: {
              // Small over all of Latvia, a clear dot close up.
              'circle-radius': [
                'interpolate',
                ['linear'],
                ['zoom'],
                6,
                size(2.5, 6),
                12,
                size(7, 10),
              ] as never,
              'circle-color': [
                'match',
                ['get', 'layer'],
                'garages',
                token('--sun'),
                'food',
                token('--moss'),
                'fuel',
                token('--paper'),
                'views',
                token('--muted'),
                token('--night'),
              ] as never,
              'circle-stroke-width': 1.5,
              'circle-stroke-color': [
                'case',
                ['==', ['get', 'layer'], 'checkpoints'],
                token('--visor'),
                token('--night'),
              ] as never,
            },
          })
          map_.addLayer({
            id: PHONE,
            type: 'circle',
            source: PHONE,
            paint: {
              'circle-radius': 7,
              'circle-color': token('--visor'),
              'circle-stroke-width': 3,
              'circle-stroke-color': token('--paper'),
            },
          })
          setStatus('ready')
        })
        map_.on('error', (event) => {
          if (!loaded && !cancelled && !('tile' in event)) setStatus('error')
        })
        map_.on('movestart', (event) => {
          if (event.originalEvent) moved.current = true
        })
        map_.on('moveend', () => {
          const { lng, lat } = map_.getCenter()
          lastView = { center: [lng, lat], zoom: map_.getZoom() }
        })
        map_.on('click', (event) => tap.current(event.point))
        map.current = map_
        library.current = lib
      })
      .catch(() => {
        if (!cancelled) setStatus('error')
      })
    return () => {
      cancelled = true
      map.current = null
      created?.remove()
    }
  }, [attempt, t])

  useEffect(() => {
    if (status === 'ready') map.current?.getSource<GeoJSONSource>(ITEMS)?.setData(collection(items))
  }, [status, items])

  // Road reports: gold pins with their age, buttons of their own (also from the keyboard).
  useEffect(() => {
    const current = map.current
    const lib = library.current
    if (status !== 'ready' || !current || !lib) return
    const markers = items.flatMap((item) => {
      if (!item.report) return []
      const when = ago(item.report.confirmedAt, i18n.language)
      const element = document.createElement('button')
      element.type = 'button'
      element.className = `report-pin${item.report.what === 'accident' ? ' is-accident' : ''}`
      const mark = document.createElement('span')
      mark.textContent = '!'
      const label = document.createElement('small')
      label.textContent = when
      element.append(mark, label)
      const marker = new lib.Marker({ element }).setLngLat(item.point).addTo(current)
      element.setAttribute('aria-label', `${t(`roadReports.kinds.${item.report.what}`)}, ${when}`)
      element.addEventListener('click', (event) => {
        event.stopPropagation()
        tap.current(current.project(item.point))
      })
      return [marker]
    })
    return () => markers.forEach((marker) => marker.remove())
  }, [status, items, t, i18n.language])

  useEffect(() => {
    const current = map.current
    if (status !== 'ready' || !current || !phone) return
    current.getSource<GeoJSONSource>(PHONE)?.setData({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Point', coordinates: phone },
    })
    // The first time, the map starts where the rider is, unless they moved it already.
    if (!moved.current) {
      moved.current = true
      current.jumpTo({ center: phone, zoom: 11 })
    }
  }, [status, phone])

  async function showWhereIAm() {
    const at = await locate()
    const current = map.current
    if (!at || !current) return
    moved.current = true
    current.easeTo({ center: at, zoom: Math.max(current.getZoom(), 13) })
  }

  return (
    <div className="layer-map">
      <div ref={container} className="layer-map__canvas" />
      {status === 'loading' ? (
        <p className="layer-map__status" role="status">
          {t('map.loading')}
        </p>
      ) : null}
      {status === 'error' ? (
        <div className="layer-map__status" role="alert">
          <p>{t('map.error')}</p>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setStatus('loading')
              setAttempt((n) => n + 1)
            }}
          >
            {t('map.retry')}
          </button>
        </div>
      ) : null}
      {status === 'ready' ? (
        <button
          type="button"
          className="iconbtn layer-map__locate"
          aria-label={t('map.locate')}
          onClick={() => void showWhereIAm()}
        >
          <Icon name="locate" />
        </button>
      ) : null}
      {problem ? (
        <p className="layer-map__note" role="status">
          {t(problem === 'denied' ? 'map.locateDenied' : 'map.locateFailed')}
        </p>
      ) : null}
    </div>
  )
}
