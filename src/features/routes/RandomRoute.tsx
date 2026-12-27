import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { routePath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { mySavedRouteIds, publishedRoutes } from '../../lib/api/routes'
import { DISTANCE_BANDS, pickRandomRoute, type DistanceBand } from './routeText'
import './Routes.css'

/**
 * Ride › Random (M12 task 4, part 2; RK-134): pick a distance band, and RoadKin opens a random
 * library route of that length that the rider hasn't saved (a guest: any). Picked on the phone
 * from the published routes; "or ridden" joins once rides are recorded (M8).
 */
export function RandomRoute({ signedIn }: { signedIn: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [band, setBand] = useState<DistanceBand>('from40to80')
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState<'none' | 'failed' | null>(null)

  async function pick() {
    setBusy(true)
    setAnswer(null)
    const [routes, saved] = await Promise.all([
      publishedRoutes(),
      signedIn
        ? mySavedRouteIds()
        : Promise.resolve({ ok: true as const, value: new Set<string>() }),
    ])
    setBusy(false)
    if (!routes.ok || !saved.ok) return setAnswer('failed')
    const route = pickRandomRoute(routes.value, band, saved.value)
    if (!route) return setAnswer('none')
    void navigate(routePath(route.id))
  }

  return (
    <section className="ride-section" aria-labelledby="ride-random">
      <h2 className="h-m" id="ride-random">
        {t('routes.random.title')}
      </h2>
      <p className="screen-note">
        {t(signedIn ? 'routes.random.intro' : 'routes.random.introGuest')}
      </p>
      <div className="chips" role="group" aria-label={t('routes.random.band')}>
        {DISTANCE_BANDS.map((value) => (
          <button
            key={value}
            type="button"
            className="chip hit"
            aria-pressed={band === value}
            onClick={() => {
              setBand(value)
              setAnswer(null)
            }}
          >
            {t(`routes.random.bands.${value}`)}
          </button>
        ))}
      </div>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void pick()}>
        <Icon name="compass" />
        {t('routes.random.pick')}
      </button>
      {answer ? (
        <p className="screen-note" role="status">
          {t(
            answer === 'failed'
              ? 'routes.failed'
              : signedIn
                ? 'routes.random.none'
                : 'routes.random.noneGuest',
          )}
        </p>
      ) : null}
    </section>
  )
}
