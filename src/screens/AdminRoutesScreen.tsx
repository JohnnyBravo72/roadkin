import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { adminRoutePath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { StaffOnly } from '../features/admin/StaffOnly'
import { adminRoutes, type Route } from '../lib/api/routes'
import '../features/admin/Admin.css'

/** Admin › Routes (M12 task 3): the route library, newest changed first. Admins only. */
export default function AdminRoutesScreen() {
  const { t } = useTranslation()
  return (
    <SubScreen title={t('admin.routes.title')} eyebrow={t('admin.title')} fallback={paths.admin}>
      <StaffOnly adminOnly>
        <RouteList />
      </StaffOnly>
    </SubScreen>
  )
}

function RouteList() {
  const { t, i18n } = useTranslation()
  const [routes, setRoutes] = useState<Route[] | null>(null)
  const [failed, setFailed] = useState(false)
  const lang = i18n.language as 'en' | 'lv' | 'ru'

  useEffect(() => {
    let current = true
    void adminRoutes().then((result) => {
      if (!current) return
      if (result.ok) setRoutes(result.value)
      else setFailed(true)
    })
    return () => {
      current = false
    }
  }, [])

  if (failed) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('admin.failed')}
      </p>
    )
  }
  if (!routes) {
    return (
      <p className="screen-note" aria-busy="true">
        {t('admin.loading')}
      </p>
    )
  }
  return (
    <section className="admin-section" aria-labelledby="admin-route-list">
      <h2 className="h-m" id="admin-route-list">
        {t('admin.routes.title')}
      </h2>
      <p className="screen-note">{t('admin.routes.intro')}</p>
      {routes.length === 0 ? <p className="screen-note">{t('admin.routes.none')}</p> : null}
      {routes.length ? (
        <ul className="card card--flush row-list">
          {routes.map((route) => (
            <li key={route.id}>
              <Link to={adminRoutePath(route.id)} className="admin-partner">
                <b>{route.title[lang] ?? route.title.en ?? t('admin.quests.untitled')}</b>
                <small>
                  {t(`admin.quests.status.${route.status}`)}
                  {route.routeKm !== null
                    ? ` · ${t('garage.km', { km: route.routeKm.toLocaleString(i18n.language) })}`
                    : ''}
                </small>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <Link to={adminRoutePath('new')} className="btn btn-primary">
        {t('admin.routes.add')}
      </Link>
    </section>
  )
}
