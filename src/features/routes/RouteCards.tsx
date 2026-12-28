import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { routePath } from '../../app/paths'
import { Art } from '../../components/art/Art'
import { Icon } from '../../components/icons/Icon'
import { questCoverUrl } from '../../lib/api/quests'
import type { RouteCard } from '../../lib/api/routes'
import { inLanguage } from '../quests/questText'
import { sketchPath, startText } from './routeText'
import './Routes.css'

/**
 * A route's picture: its cover, with the outline small in a corner of its own; without one, the
 * outline (no map tiles to load); with neither, the drawing of a road.
 */
function RoutePicture({ route }: { route: RouteCard }) {
  const path = route.sketch ? sketchPath(route.sketch) : null
  const sketch = path ? (
    <svg className="route-sketch" viewBox="0 0 100 60" aria-hidden="true" focusable="false">
      <path d={path} />
    </svg>
  ) : null
  return (
    <span className={route.coverPath ? 'route-card__picture has-cover' : 'route-card__picture'}>
      {route.coverPath ? <img src={questCoverUrl(route.coverPath)} alt="" /> : null}
      {sketch ?? (route.coverPath ? null : <Art name="route" />)}
    </span>
  )
}

/** Save (+) or Saved (✓): a 44 px button beside the card, not inside its link. */
export function SaveRouteButton({
  title,
  saved,
  onToggle,
}: {
  title: string
  saved: boolean
  onToggle: () => void
}) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      className="route-save"
      aria-pressed={saved}
      aria-label={t('routes.saveLabel', { title })}
      onClick={onToggle}
    >
      <Icon name={saved ? 'check' : 'plus'} />
    </button>
  )
}

/**
 * The library's cards (DESIGN.md, Route library): a picture (cover or outline), the name in the display font, km
 * and surface in mono, where it starts, the learner tag, and Save for a signed-in rider.
 */
export function RouteCards({
  routes,
  saved,
  onToggle,
}: {
  routes: RouteCard[]
  /** The rider's saved routes; null for a guest, who has no Save. */
  saved: Set<string> | null
  onToggle: (routeId: string) => void
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  return (
    <ul className="route-cards">
      {routes.map((route) => {
        const title = inLanguage(route.title, lang)
        const start = startText(route, t)
        return (
          <li key={route.id} className="card card--flush route-card">
            <Link to={routePath(route.id)} className="route-card__link">
              <RoutePicture route={route} />
              <span className="route-card__body">
                <b className="h-m">{title}</b>
                <span className="route-card__facts num">
                  {route.routeKm !== null
                    ? t('garage.km', { km: route.routeKm.toLocaleString(lang) })
                    : null}
                  {route.routeKm !== null ? ' · ' : null}
                  {t(`routes.surfaces.${route.surface}`)}
                </span>
                {start ? <small>{start}</small> : null}
                {route.learnerFriendly ? (
                  <span className="status-pill">{t('routes.learner')}</span>
                ) : null}
              </span>
            </Link>
            {saved ? (
              <SaveRouteButton
                title={title}
                saved={saved.has(route.id)}
                onToggle={() => onToggle(route.id)}
              />
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
