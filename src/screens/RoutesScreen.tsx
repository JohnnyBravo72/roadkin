import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { EmptyState } from '../components/art/EmptyState'
import { CardPlaceholders } from '../components/cover/CardPlaceholders'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { RouteCards } from '../features/routes/RouteCards'
import { filterRoutes, type RouteFilter } from '../features/routes/routeText'
import { useRouteLibrary } from '../features/routes/useRouteLibrary'
import { useSavedRoutes } from '../features/routes/useSavedRoutes'
import { ROUTE_KINDS } from '../lib/api/routes'

const FILTERS: RouteFilter[] = ['all', ...ROUTE_KINDS, 'learner']

/**
 * The route library (M12 task 4, RK-051, RK-130; /routes, from Ride and Pitstop): routes picked by
 * RoadKin, newest first, with the filters All · each kind of road · Learner-friendly. Open signed
 * out too (D32); Save needs an account.
 */
export function RoutesScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()
  const { ids, toggle } = useSavedRoutes(status === 'signedIn')
  const { value: routes, error } = useRouteLibrary()
  const [filter, setFilter] = useState<RouteFilter>('all')

  const shown = routes ? filterRoutes(routes, filter) : []
  return (
    <SubScreen
      title={t('routes.title')}
      eyebrow={t('screens.ride.title')}
      intro={t('routes.intro')}
      fallback={paths.ride}
    >
      <div className="chips" role="group" aria-label={t('routes.filter')}>
        {FILTERS.map((value) => (
          <button
            key={value}
            type="button"
            className="chip hit"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {t(
              value === 'all'
                ? 'routes.all'
                : value === 'learner'
                  ? 'routes.learner'
                  : `routes.kinds.${value}`,
            )}
          </button>
        ))}
      </div>
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('routes.failed')}
        </p>
      ) : !routes ? (
        <CardPlaceholders text={t('routes.loading')} wide={false} />
      ) : shown.length === 0 ? (
        <EmptyState art="route" text={t(routes.length ? 'routes.noneHere' : 'routes.none')} />
      ) : (
        <RouteCards
          routes={shown}
          saved={status === 'signedIn' ? ids : null}
          onToggle={(id) => void toggle(id)}
        />
      )}
    </SubScreen>
  )
}
