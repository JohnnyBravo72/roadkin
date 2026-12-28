import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { EmptyState } from '../components/art/EmptyState'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { RouteCards } from '../features/routes/RouteCards'
import { useSavedRoutes } from '../features/routes/useSavedRoutes'
import { mySavedRoutes, type RouteCard } from '../lib/api/routes'

/**
 * Home › Saved routes (M12 task 4, RK-045; /routes/saved): the library's cards, only the rider's
 * saved routes that are still in the library, the latest saved first. Taking one off keeps it on
 * screen until the rider leaves, so a mistaken tap can be undone.
 */
export function SavedRoutesScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()
  return (
    <SubScreen
      title={t('routes.savedTitle')}
      eyebrow={t('screens.home.title')}
      fallback={paths.home}
    >
      {status === 'signedIn' ? (
        <SavedList />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('routes.signIn')} />
      ) : null}
    </SubScreen>
  )
}

function SavedList() {
  const { t } = useTranslation()
  const { ids, toggle } = useSavedRoutes(true)
  const [routes, setRoutes] = useState<RouteCard[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    void mySavedRoutes().then((result) => {
      if (!current) return
      setFailed(!result.ok)
      if (result.ok) setRoutes(result.value)
    })
    return () => {
      current = false
    }
  }, [])

  if (failed) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('routes.failed')}
      </p>
    )
  }
  if (!routes) {
    return (
      <p className="screen-note" aria-busy="true">
        {t('routes.loading')}
      </p>
    )
  }
  if (routes.length === 0) {
    return (
      <EmptyState art="route" text={t('routes.savedNone')}>
        <Link className="btn btn-primary" to={paths.routes}>
          <Icon name="route" />
          {t('routes.openLibrary')}
        </Link>
      </EmptyState>
    )
  }
  return <RouteCards routes={routes} saved={ids} onToggle={(id) => void toggle(id)} />
}
