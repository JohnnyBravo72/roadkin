import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { adminRouteDrawPath, adminRoutePath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { CoverSection } from '../features/admin/CoverSection'
import { GpxLine } from '../features/admin/GpxLine'
import { QuestHistory } from '../features/admin/quests/QuestHistory'
import { RouteForm } from '../features/admin/routes/RouteForm'
import { RoutePublish } from '../features/admin/routes/RoutePublish'
import { StaffOnly } from '../features/admin/StaffOnly'
import { useAuth } from '../features/auth/authContext'
import { adminRoute, saveRouteLine, setRouteCover, type Route } from '../lib/api/routes'
import '../features/admin/Admin.css'

/** Admin › Routes › one route, or a new draft (M12 task 3). Admins only. */
export default function AdminRouteScreen() {
  const { t } = useTranslation()
  const { routeId = 'new' } = useParams()
  const isNew = routeId === 'new'
  return (
    <SubScreen
      title={t(isNew ? 'admin.routes.new' : 'admin.routes.edit')}
      eyebrow={t('admin.routes.title')}
      fallback={paths.adminRoutes}
    >
      <StaffOnly adminOnly>
        <RouteEditor key={routeId} id={isNew ? null : routeId} />
      </StaffOnly>
    </SubScreen>
  )
}

function RouteEditor({ id }: { id: string | null }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'error' } | { status: 'ready'; route: Route | null }
  >(id ? { status: 'loading' } : { status: 'ready', route: null })
  // A new line, cover or status loads the route again.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!id) return
    let current = true
    void adminRoute(id).then((result) => {
      if (current)
        setState(result.ok ? { status: 'ready', route: result.value } : { status: 'error' })
    })
    return () => {
      current = false
    }
  }, [id, attempt])

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('admin.loading')}
      </p>
    )
  }
  if (state.status === 'error' || (id && !state.route)) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t(state.status === 'error' ? 'admin.failed' : 'admin.routes.missing')}
      </p>
    )
  }
  const route = state.route
  const reload = () => setAttempt((n) => n + 1)
  return (
    <>
      <RouteForm
        route={route}
        // A new draft opens as itself, ready for its line and cover.
        onSaved={(savedId) =>
          void navigate(id ? paths.adminRoutes : adminRoutePath(savedId), { replace: true })
        }
        onDeleted={() => void navigate(paths.adminRoutes, { replace: true })}
      />
      {route ? (
        <>
          <GpxLine
            id={route.id}
            title={t('admin.routes.line')}
            line={route.routeLine}
            km={route.routeKm}
            editable
            texts={{
              empty: t('admin.routes.noLine'),
              saved: t('admin.routes.lineSaved'),
              note: t('admin.routes.lineNote'),
            }}
            save={(points) => saveRouteLine(route.id, points)}
            onChanged={reload}
          >
            <Link to={adminRouteDrawPath(route.id)} className="btn btn-ghost">
              <Icon name="pin" />
              {t('admin.routes.draw.open')}
            </Link>
          </GpxLine>
          <CoverSection
            id={route.id}
            coverPath={route.coverPath}
            save={(image) => setRouteCover(route.id, image, route.coverPath)}
            onChanged={reload}
          />
          {user ? <QuestHistory ownId={user.id} rowIds={[route.id]} /> : null}
          <RoutePublish route={route} onChanged={reload} />
        </>
      ) : null}
    </>
  )
}
