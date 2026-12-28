import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { MapCreditControl } from './mapCreditControl'
import { loadMapLibre, loadStyle, type MapLibre } from './loadMapLibre'
import type { GeoJSONSource, Map as MapLibreMap, Marker } from './maplibre'
import { LATVIA_VIEW, type LngLat } from './mapStyle'
import { boundsOf, type MapPoint } from './points'
import { usePhonePosition } from './usePhonePosition'
import './MapPicker.css'
import './RouteMap.css'

const LINE = 'points-line'
const round6 = (n: number) => Math.round(n * 1e6) / 1e6

/**
 * Several marks on one map, in their order: tap the map to add one at the end, drag one to move
 * it, tap one to pick it and take it away; Undo goes back a step. "Mark the middle of the map"
 * works from the keyboard too. `connect` joins the marks with straight lines (a route drawn by
 * hand). The marks live with the caller, which saves them; the phone's position only moves the map.
 */
export function PointsMap({
  points,
  onChange,
  max,
  how,
  connect = false,
}: {
  points: MapPoint[]
  onChange: (points: MapPoint[]) => void
  max: number
  how: string
  connect?: boolean
}) {
  const { t } = useTranslation()
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibreMap | null>(null)
  const library = useRef<MapLibre | null>(null)
  const start = useRef(points)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [history, setHistory] = useState<MapPoint[][]>([])
  const { phone, problem, locate } = usePhonePosition()

  const change = (next: MapPoint[], pick: number | null = null) => {
    setHistory((last) => [...last, points])
    setPicked(pick)
    onChange(next)
  }
  const add = ({ lng, lat }: { lng: number; lat: number }) => {
    if (points.length >= max) return
    change([...points, { at: [round6(lng), round6(lat)] }])
  }
  // The map's own handlers are set once; they call what this render says.
  const addNow = useRef(add)
  useEffect(() => {
    addNow.current = add
  })

  useEffect(() => {
    let cancelled = false
    let loaded = false
    let created: MapLibreMap | null = null
    Promise.all([loadMapLibre(), loadStyle()])
      .then(([lib, style]) => {
        if (cancelled || !container.current) return
        const bounds = boundsOf(start.current.map((point) => point.at))
        created = new lib.Map({
          container: container.current,
          style,
          ...(bounds
            ? { bounds, fitBoundsOptions: { padding: 48, maxZoom: 14 } }
            : { center: LATVIA_VIEW.center, zoom: LATVIA_VIEW.zoom }),
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          locale: { 'Map.Title': t('map.label') },
        })
        created.touchZoomRotate.disableRotation()
        created.addControl(
          new MapCreditControl({ osm: t('map.credit.osm'), show: t('map.credit.show') }),
          'bottom-left',
        )
        created.on('load', () => {
          loaded = true
          if (!cancelled) setStatus('ready')
        })
        created.on('error', (event) => {
          if (!loaded && !cancelled && !('tile' in event)) setStatus('error')
        })
        created.on('click', (event) => addNow.current(event.lngLat))
        library.current = lib
        map.current = created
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

  // The marks, drawn again whenever they change.
  useEffect(() => {
    const lib = library.current
    const current = map.current
    if (status !== 'ready' || !lib || !current) return
    const markers = points.map((point, index): Marker => {
      const element = document.createElement('button')
      element.type = 'button'
      element.className = index === picked ? 'map-mark is-picked' : 'map-mark'
      element.setAttribute('aria-pressed', String(index === picked))
      element.innerHTML = `<span class="route-pin num">${index + 1}</span>`
      const marker = new lib.Marker({ element, draggable: true }).setLngLat(point.at).addTo(current)
      // After addTo, which gives every marker MapLibre's own label.
      element.setAttribute('aria-label', t('map.points.mark', { number: index + 1 }))
      element.addEventListener('click', (event) => {
        // Not a tap on the map: no new mark under this one.
        event.stopPropagation()
        setPicked(index)
      })
      marker.on('dragend', () => {
        const { lng, lat } = marker.getLngLat()
        change(
          points.map((p, i) => (i === index ? { ...p, at: [round6(lng), round6(lat)] } : p)),
          index,
        )
      })
      return marker
    })
    return () => markers.forEach((marker) => marker.remove())
    // `change` is this render's own; the marks are drawn again whenever `points` is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, points, picked, t])

  useEffect(() => {
    const current = map.current
    if (status !== 'ready' || !current || !connect) return
    const data = {
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'LineString' as const, coordinates: points.map((point) => point.at) },
    }
    const source = current.getSource<GeoJSONSource>(LINE)
    if (source) {
      source.setData(data)
      return
    }
    current.addSource(LINE, { type: 'geojson', data })
    current.addLayer({
      id: LINE,
      type: 'line',
      source: LINE,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': getComputedStyle(document.documentElement).getPropertyValue('--visor').trim(),
        'line-width': 4,
      },
    })
  }, [status, points, connect])

  async function showWhereIAm() {
    const at = phone ?? (await locate())
    if (at) map.current?.easeTo({ center: at as LngLat, zoom: 14 })
  }

  return (
    <div className="map-picker">
      <p className="map-picker__how">{how}</p>
      <div className="map-picker__frame">
        <div ref={container} className="map-picker__map" />
        {status === 'loading' ? (
          <p className="map-picker__status" role="status">
            {t('map.loading')}
          </p>
        ) : null}
        {status === 'error' ? (
          <div className="map-picker__status" role="alert">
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
            className="iconbtn map-picker__locate"
            aria-label={t('map.locate')}
            onClick={() => void showWhereIAm()}
          >
            <Icon name="locate" />
          </button>
        ) : null}
      </div>
      {problem ? (
        <p className="map-picker__problem" role="status">
          {t(problem === 'denied' ? 'map.locateDenied' : 'map.locateFailed')}
        </p>
      ) : null}
      <p className="map-picker__state" aria-live="polite">
        {t('map.points.count', { count: points.length })}
        {points.length >= max ? ` ${t('map.points.full')}` : ''}
      </p>
      <div className="map-picker__actions">
        <button
          type="button"
          className="btn btn-ghost"
          disabled={status !== 'ready' || points.length >= max}
          onClick={() => map.current && add(map.current.getCenter())}
        >
          <Icon name="pin" />
          {t('map.points.middle')}
        </button>
        {picked !== null && points[picked] ? (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => change(points.filter((_, i) => i !== picked))}
          >
            <Icon name="trash" />
            {t('map.points.remove', { number: picked + 1 })}
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn-ghost"
          disabled={history.length === 0}
          onClick={() => {
            onChange(history[history.length - 1])
            setHistory(history.slice(0, -1))
            setPicked(null)
          }}
        >
          <Icon name="back" />
          {t('map.points.undo')}
        </button>
      </div>
    </div>
  )
}
