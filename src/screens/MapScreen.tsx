import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Icon } from '../components/icons/Icon'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { useStaffRole } from '../features/admin/useStaffRole'
import { ReportFound } from '../features/map/ReportFound'
import { ReportSheet } from '../features/map/ReportSheet'
import { useSheet } from '../components/sheet/sheetContext'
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

/** Others' reports and votes show within a minute while the map is open. */
const REPORTS_EVERY_MS = 60_000

type Loaded = Partial<Record<MapLayer, { items: MapItem[]; complete: boolean }>>

/**
 * The Map tab (M12 task 5, RK-076; D30, D44, D58): a full-screen map with the layers the rider
 * picks, remembered on the phone, and their own place. A tap lists what is there; each opens its
 * page. Road reports (task 6) with + Accident and + Observation, for signed-in riders. No riders and
 * no radar in the web app. Open signed out.
 */

export function MapScreen() {
  const { t, i18n } = useTranslation()
  useDocumentTitle(t('screens.map.title'))
  const { status, user } = useAuth()
  const signedIn = status === 'signedIn'
  const staff = useStaffRole(signedIn ? (user?.id ?? null) : null)
  const sheet = useSheet()
  const shown = signedIn ? MAP_LAYERS : MAP_LAYERS.filter((layer) => layer !== 'reports')
  const [chosen, setLayers] = useState<MapLayer[]>(rememberedLayers)
  const [loaded, setLoaded] = useState<Loaded>({})
  const layers = useMemo(
    () => (signedIn ? chosen : chosen.filter((layer) => layer !== 'reports')),
    [chosen, signedIn],
  )
  // Kept by key, so what is found changes with the layers: a report that is gone leaves the card.
  const [foundKeys, setFoundKeys] = useState<string[]>([])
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
  const found = foundKeys.flatMap((key) => items.find((item) => item.key === key) ?? [])
  const missing = layers.some((layer) => loaded[layer]?.complete === false)

  const reloadReports = useCallback(async () => {
    const result = await loadLayer('reports')
    if (mounted.current && result.complete) setLoaded((last) => ({ ...last, reports: result }))
  }, [])
  const reportsOn = layers.includes('reports')
  useEffect(() => {
    if (!reportsOn) return
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void reloadReports()
    }, REPORTS_EVERY_MS)
    return () => clearInterval(timer)
  }, [reportsOn, reloadReports])

  function report(kind: 'accident' | 'observation') {
    setFoundKeys([])
    sheet.open(
      signedIn ? (
        <ReportSheet
          kind={kind}
          onReported={() => {
            // Shown at once, also when the layer was off.
            if (!chosen.includes('reports')) toggle('reports')
            void reloadReports()
          }}
        />
      ) : (
        <div className="wrap report-sheet">
          <h2 className="h-m report-sheet__title">{t('roadReports.title')}</h2>
          <SignInFirst text={t('roadReports.signIn')} />
        </div>
      ),
      { label: t('roadReports.title') },
    )
  }

  function toggle(layer: MapLayer) {
    const next = chosen.includes(layer) ? chosen.filter((one) => one !== layer) : [...chosen, layer]
    setLayers(next)
    rememberLayers(next)
    setFoundKeys([])
  }

  const nameOf = (item: MapItem) =>
    (typeof item.name === 'string' ? item.name : inLanguage(item.name, i18n.language)) ||
    t(`screens.map.kinds.${item.layer as Exclude<MapLayer, 'reports'>}`)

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
          {shown.map((layer) => (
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
        <LayerMap items={items} onTap={(items) => setFoundKeys(items.map((item) => item.key))} />
        {missing ? (
          <p className="map-tab__note" role="status">
            {t('screens.map.missing')}
          </p>
        ) : null}
        {found.length ? (
          <section className="card card--flush map-found" aria-labelledby="map-found">
            <div className="map-found__head">
              <h2 className="eyebrow" id="map-found">
                {t('screens.map.found')}
              </h2>
              <button
                type="button"
                className="iconbtn"
                aria-label={t('screens.map.closeFound')}
                onClick={() => setFoundKeys([])}
              >
                <Icon name="x" />
              </button>
            </div>
            <ul aria-live="polite">
              {found.map((item) => (
                <li key={item.key}>
                  {item.report ? (
                    <ReportFound
                      report={item.report}
                      role={staff.status === 'ready' ? staff.role : null}
                      onChanged={() => void reloadReports()}
                    />
                  ) : (
                    <Link to={item.to} className="map-found__row">
                      <span className={`map-dot is-${item.layer}`} aria-hidden="true" />
                      <span className="map-found__text">
                        <b>{nameOf(item)}</b>
                        <small>
                          {item.source === 'quest'
                            ? inLanguage(item.detail, i18n.language)
                            : item.source === 'osm'
                              ? t('pitstop.category.fromOsm')
                              : t(
                                  `screens.map.kinds.${item.layer as Exclude<MapLayer, 'reports'>}`,
                                )}
                        </small>
                        <Sponsored partner={item} />
                      </span>
                      <Icon name="next" className="row-link__chevron" />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <div className="map-report" role="group" aria-label={t('roadReports.title')}>
            {(['accident', 'observation'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                className="btn map-report__btn"
                onClick={() => report(kind)}
              >
                <Icon name="plus" />
                {t(`roadReports.${kind}`)}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
