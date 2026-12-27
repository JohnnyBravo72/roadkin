import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Icon } from '../components/icons/Icon'
import { LayerMap } from '../features/map/LayerMap'
import {
  loadLayer,
  MAP_LAYERS,
  rememberedLayers,
  rememberLayers,
  type MapItem,
  type MapLayer,
} from '../features/map/mapLayers'
import { Sponsored } from '../features/pitstop/Sponsored'
import { inLanguage } from '../features/quests/questText'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import '../features/map/LayerMap.css'
import '../features/pitstop/Pitstop.css'

type Loaded = Partial<Record<MapLayer, { items: MapItem[]; complete: boolean }>>

/**
 * The Map tab (M12 task 5, RK-076; D30, D44, D58): a full-screen map with the layers the rider
 * picks, remembered on the phone, and their own place. A tap lists what is there; each opens its
 * page. Road reports join with task 6. No riders and no radar, ever in the web app. Open signed out.
 */
export function MapScreen() {
  const { t, i18n } = useTranslation()
  useDocumentTitle(t('screens.map.title'))
  const [layers, setLayers] = useState<MapLayer[]>(rememberedLayers)
  const [loaded, setLoaded] = useState<Loaded>({})
  const [found, setFound] = useState<MapItem[]>([])
  const asked = useRef(new Set<MapLayer>())
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // Each layer is read the first time it is shown.
  useEffect(() => {
    for (const layer of layers) {
      if (asked.current.has(layer)) continue
      asked.current.add(layer)
      void loadLayer(layer).then((result) => {
        // One that wasn't complete is asked for again the next time it is turned on.
        if (!result.complete) asked.current.delete(layer)
        if (mounted.current) setLoaded((last) => ({ ...last, [layer]: result }))
      })
    }
  }, [layers])

  const items = useMemo(
    () =>
      MAP_LAYERS.flatMap((layer) => (layers.includes(layer) ? (loaded[layer]?.items ?? []) : [])),
    [layers, loaded],
  )
  const missing = layers.some((layer) => loaded[layer]?.complete === false)

  function toggle(layer: MapLayer) {
    const next = layers.includes(layer) ? layers.filter((one) => one !== layer) : [...layers, layer]
    setLayers(next)
    rememberLayers(next)
    setFound([])
  }

  const nameOf = (item: MapItem) =>
    (typeof item.name === 'string' ? item.name : inLanguage(item.name, i18n.language)) ||
    t(`screens.map.kinds.${item.layer}`)

  return (
    <div className="map-tab">
      <div className="map-tab__head">
        <div className="wrap">
          <div className="first-row">
            <h1 className="h-l screen-title">{t('screens.map.title')}</h1>
          </div>
        </div>
        <div
          className="chips map-tab__layers"
          role="group"
          aria-label={t('screens.map.layersLabel')}
        >
          {MAP_LAYERS.map((layer) => (
            <button
              key={layer}
              type="button"
              className="chip hit"
              aria-pressed={layers.includes(layer)}
              onClick={() => toggle(layer)}
            >
              <span className={`map-dot is-${layer}`} aria-hidden="true" />
              {t(`screens.map.layers.${layer}`)}
            </button>
          ))}
        </div>
      </div>
      {/* The map moves sideways itself, also while it loads: no tab swipe here (D84). */}
      <div className="map-tab__body" data-no-tab-swipe>
        <LayerMap items={items} onTap={setFound} />
        {missing ? (
          <p className="map-tab__note" role="status">
            {t('screens.map.missing')}
          </p>
        ) : null}
        {found.length ? (
          <section className="card map-found" aria-labelledby="map-found">
            <div className="map-found__head">
              <h2 className="eyebrow" id="map-found">
                {t('screens.map.found')}
              </h2>
              <button
                type="button"
                className="iconbtn"
                aria-label={t('screens.map.closeFound')}
                onClick={() => setFound([])}
              >
                <Icon name="x" />
              </button>
            </div>
            <ul aria-live="polite">
              {found.map((item) => (
                <li key={item.key}>
                  <Link to={item.to} className="map-found__row">
                    <span className={`map-dot is-${item.layer}`} aria-hidden="true" />
                    <span className="map-found__text">
                      <b>{nameOf(item)}</b>
                      <small>
                        {item.source === 'quest'
                          ? inLanguage(item.detail, i18n.language)
                          : item.source === 'osm'
                            ? t('pitstop.category.fromOsm')
                            : t(`screens.map.kinds.${item.layer}`)}
                      </small>
                      <Sponsored partner={item} />
                    </span>
                    <Icon name="next" className="row-link__chevron" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  )
}
