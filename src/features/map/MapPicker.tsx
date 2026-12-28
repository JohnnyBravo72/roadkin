import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { MapCreditControl } from './mapCreditControl'
import { loadMapLibre, loadStyle, type MapLibre } from './loadMapLibre'
import type { GeoJSONSource, Map as MapLibreMap, Marker } from './maplibre'
import { LATVIA_VIEW, POINT_ZOOM, isNearPhone, type LngLat } from './mapStyle'
import { usePhonePosition } from './usePhonePosition'
import { useSheet } from '../../components/sheet/sheetContext'
import type { PickPointOptions } from './useMapPicker'
import './MapPicker.css'

interface MapPickerProps {
  title: string
  /** The point chosen before, if any: the map opens on it with the pin there. */
  initial?: LngLat | null
  onConfirm: (point: LngLat) => void
  /**
   * In a sheet that takes its full height: the map takes the space left, and the actions stay
   * at the bottom, always on screen without scrolling.
   */
  fill?: boolean
}

type Status = 'loading' | 'ready' | 'error'

/** Where the rider is now: a small dot, on this screen only. */
const PHONE_LAYER = 'phone-position'

/** About 10 cm: more digits would only suggest a precision no pin has. */
function round6([lon, lat]: LngLat): LngLat {
  return [Math.round(lon * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6]
}

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

function pinElement(): HTMLElement {
  const element = document.createElement('div')
  element.className = 'map-pin'
  element.innerHTML = '<span class="map-pin__head"></span>'
  return element
}

/**
 * The map point picker (M5.1): tap the map to put the pin there, drag the pin to move it, or
 * pin the middle of the map (also from the keyboard: the arrow keys move the map). The map
 * library and OpenFreeMap's style are only downloaded when the picker opens. Every map shows
 * OpenFreeMap's credit and "© OpenStreetMap contributors". A pin close to the phone's current
 * position gets the "meet at a public place" hint; that position never leaves the phone.
 */
export function MapPicker({ title, initial = null, onConfirm, fill = false }: MapPickerProps) {
  const { t } = useTranslation()
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibreMap | null>(null)
  const library = useRef<MapLibre | null>(null)
  const marker = useRef<Marker | null>(null)
  const start = useRef(initial)
  // Once the rider moves the map, it no longer jumps to their position by itself.
  const moved = useRef(false)
  const [status, setStatus] = useState<Status>('loading')
  const [attempt, setAttempt] = useState(0)
  const [point, setPoint] = useState<LngLat | null>(initial)
  const { phone, problem, locate } = usePhonePosition()

  useEffect(() => {
    let cancelled = false
    let created: MapLibreMap | null = null
    let loaded = false
    Promise.all([loadMapLibre(), loadStyle()])
      .then(([lib, style]) => {
        if (cancelled || !container.current) return
        const at = start.current
        created = new lib.Map({
          container: container.current,
          style,
          center: at ?? LATVIA_VIEW.center,
          zoom: at ? POINT_ZOOM : LATVIA_VIEW.zoom,
          // Our own credit below (MapCreditControl).
          attributionControl: false,
          // North stays up: a picker has no use for turning or tilting the map.
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          locale: { 'Map.Title': t('map.label'), 'Marker.Title': t('map.picker.pin') },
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
        // Before the first picture, an error that isn't one tile means there is no map. Missing
        // tiles later only leave a gap, and the map tries them again as it moves.
        created.on('error', (event) => {
          if (!loaded && !cancelled && !('tile' in event)) setStatus('error')
        })
        created.on('movestart', (event) => {
          if (event.originalEvent) moved.current = true
        })
        created.on('click', (event) => setPoint(round6([event.lngLat.lng, event.lngLat.lat])))
        library.current = lib
        map.current = created
      })
      .catch(() => {
        if (!cancelled) setStatus('error')
      })
    return () => {
      cancelled = true
      marker.current = null
      map.current = null
      created?.remove()
    }
  }, [attempt, t])

  // The pin follows the chosen point; dragging it chooses a new one.
  useEffect(() => {
    const lib = library.current
    const current = map.current
    if (status !== 'ready' || !lib || !current) return
    if (!point) {
      marker.current?.remove()
      marker.current = null
      return
    }
    if (marker.current) {
      marker.current.setLngLat(point)
      return
    }
    const pin = new lib.Marker({ element: pinElement(), draggable: true, anchor: 'bottom' })
      .setLngLat(point)
      .addTo(current)
    pin.on('dragend', () => {
      const { lng, lat } = pin.getLngLat()
      setPoint(round6([lng, lat]))
    })
    marker.current = pin
  }, [status, point])

  // The rider's own position as a dot. With no point yet, the map starts there.
  useEffect(() => {
    const current = map.current
    if (status !== 'ready' || !current) return
    const data = {
      type: 'FeatureCollection' as const,
      features: phone
        ? [
            {
              type: 'Feature' as const,
              geometry: { type: 'Point' as const, coordinates: phone },
              properties: {},
            },
          ]
        : [],
    }
    const source = current.getSource<GeoJSONSource>(PHONE_LAYER)
    if (source) {
      source.setData(data)
    } else {
      current.addSource(PHONE_LAYER, { type: 'geojson', data })
      current.addLayer({
        id: PHONE_LAYER,
        type: 'circle',
        source: PHONE_LAYER,
        paint: {
          'circle-radius': 7,
          'circle-color': token('--visor'),
          'circle-stroke-width': 3,
          'circle-stroke-color': token('--paper'),
        },
      })
    }
    if (phone && !start.current && !moved.current) {
      moved.current = true
      current.jumpTo({ center: phone, zoom: 13 })
    }
  }, [status, phone])

  async function showWhereIAm() {
    const at = await locate()
    const current = map.current
    if (!at || !current) return
    moved.current = true
    current.easeTo({ center: at, zoom: Math.max(current.getZoom(), 14) })
  }

  function pinTheMiddle() {
    const current = map.current
    if (!current) return
    const { lng, lat } = current.getCenter()
    setPoint(round6([lng, lat]))
  }

  const near = isNearPhone(point, phone)

  return (
    <div className={fill ? 'map-picker map-picker--fill' : 'map-picker'}>
      <h2 className="h-m map-picker__title">{title}</h2>
      <p className="map-picker__how">{t('map.picker.how')}</p>
      <div className="map-picker__frame">
        <div ref={container} className="map-picker__map" />
        {status === 'loading' && (
          <p className="map-picker__status" role="status">
            {t('map.loading')}
          </p>
        )}
        {status === 'error' && (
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
        )}
        {status === 'ready' && (
          <button
            type="button"
            className="iconbtn map-picker__locate"
            aria-label={t('map.locate')}
            onClick={() => void showWhereIAm()}
          >
            <Icon name="locate" />
          </button>
        )}
      </div>
      {problem && (
        <p className="map-picker__problem" role="status">
          {t(problem === 'denied' ? 'map.locateDenied' : 'map.locateFailed')}
        </p>
      )}
      <p className="map-picker__state" aria-live="polite">
        {point ? t('map.picker.placed') : t('map.picker.none')}
      </p>
      {near && (
        <p className="map-picker__hint">
          <Icon name="info" />
          <span>{t('map.picker.publicPlace')}</span>
        </p>
      )}
      <div className="map-picker__actions">
        <button
          type="button"
          className="btn btn-ghost"
          disabled={status !== 'ready'}
          onClick={pinTheMiddle}
        >
          <Icon name="pin" />
          {t('map.picker.pinMiddle')}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!point}
          onClick={() => point && onConfirm(point)}
        >
          {t('map.picker.use')}
        </button>
      </div>
    </div>
  )
}

/**
 * The picker as the sheet's content. It asks for the sheet itself: the screen that opened it
 * holds the sheet as it was before it opened, whose close() does nothing.
 */
export function MapPickerSheet({ title, initial, onPick }: PickPointOptions) {
  const sheet = useSheet()
  return (
    <div className="wrap map-picker-sheet">
      <MapPicker
        fill
        title={title}
        initial={initial}
        onConfirm={(point) => {
          sheet.close()
          onPick(point)
        }}
      />
    </div>
  )
}
