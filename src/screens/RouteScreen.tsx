import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { paths, questChallengePath, questPath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { PagePlaceholder } from '../components/cover/PagePlaceholder'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { RouteMap } from '../features/map/RouteMap'
import { usePhonePosition } from '../features/map/usePhonePosition'
import { FromYou, FromYouControl } from '../features/quests/FromYou'
import { inLanguage } from '../features/quests/questText'
import { directionsHere } from '../features/rideOut/directions'
import { gpxFileName, routeGpx, routeLink } from '../features/routes/routeFiles'
import { startText } from '../features/routes/routeText'
import { keptRouteCard } from '../features/routes/useRouteLibrary'
import { useSavedRoutes } from '../features/routes/useSavedRoutes'
import { appRoot } from '../lib/appRoot'
import { routeDetail, type RouteCard, type RouteDetail } from '../lib/api/routes'
import { useKept } from '../lib/kept/useKept'
import '../features/quests/Quests.css'
import '../features/routes/Routes.css'

/**
 * A library route's page (M12 task 4, RK-044, RK-051; /routes/<id>): cover, summary, km, surface,
 * where it starts, its kinds and learner tag, the line on the map; Ride it (Directions to the start
 * in the phone's maps app), Download GPX, Save, Post as a ride-out, Share, and Challenge friends
 * when a published quest runs on it. Open signed out (D32); an admin sees a draft as its preview.
 * Recording with the route on the map waits for Record (M8 task 3).
 */
export function RouteScreen() {
  const { routeId = '' } = useParams()
  return <RoutePage key={routeId} id={routeId} />
}

/** Before the route is read, or without one. */
function RouteFrame({
  loading = false,
  card,
  children,
}: {
  loading?: boolean
  /** From the library it was opened from: its name and cover are there at once. */
  card?: RouteCard
  children: ReactNode
}) {
  const { t, i18n } = useTranslation()
  return (
    <SubScreen
      title={card ? inLanguage(card.title, i18n.language) : t('routes.routeTitle')}
      eyebrow={t('routes.title')}
      fallback={paths.routes}
      hero={
        card
          ? { photo: card.coverPath, art: 'route' }
          : loading
            ? { photo: null, art: null }
            : undefined
      }
    >
      {children}
    </SubScreen>
  )
}

function RoutePage({ id }: { id: string }) {
  const { t, i18n } = useTranslation()
  const { status } = useAuth()
  const signedIn = status === 'signedIn'
  const { ids, toggle } = useSavedRoutes(signedIn)
  const { phone, problem, locate } = usePhonePosition()
  // A draft (an admin's preview) is never kept on the phone.
  const loaded = useKept(
    `route:${id}`,
    (route: RouteDetail | null) => (route?.status === 'published' ? 'public' : 'visit'),
    () => routeDetail(id),
  )
  const route = loaded.value
  const lang = i18n.language

  if (route === undefined && !loaded.error) {
    return (
      <RouteFrame loading card={keptRouteCard(id)}>
        <PagePlaceholder text={t('routes.loading')} />
      </RouteFrame>
    )
  }
  if (route === undefined) {
    return (
      <RouteFrame>
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('routes.failed')}
        </p>
      </RouteFrame>
    )
  }
  if (!route) {
    return (
      <RouteFrame>
        <p className="screen-text">{t('routes.missing')}</p>
      </RouteFrame>
    )
  }
  const title = inLanguage(route.title, lang)
  const summary = inLanguage(route.summary, lang)
  const start = startText(route, t)
  const startPoint = route.routeLine?.[0] ?? null
  const saved = ids?.has(route.id) ?? false
  const published = route.status === 'published'

  return (
    <SubScreen
      title={title}
      eyebrow={t('routes.title')}
      fallback={paths.routes}
      hero={{ photo: route.coverPath, art: 'route' }}
    >
      {!published ? (
        <p className="form-msg" role="status">
          <Icon name="info" />
          {t('routes.previewNote')}
        </p>
      ) : null}
      <div className="fact-chips">
        {route.routeKm !== null ? (
          <span className="fact-chip num">
            {t('garage.km', { km: route.routeKm.toLocaleString(lang) })}
          </span>
        ) : null}
        <span className="fact-chip">{t(`routes.surfaces.${route.surface}`)}</span>
        {route.learnerFriendly ? <span className="fact-chip">{t('routes.learner')}</span> : null}
      </div>
      <div className="place-actions">
        {startPoint ? (
          <a className="btn btn-primary" href={directionsHere(startPoint, title)}>
            <Icon name="route" />
            {t('routes.rideIt')}
          </a>
        ) : null}
        {published && signedIn ? (
          <button
            type="button"
            className={startPoint ? 'btn btn-ghost place-actions__side' : 'btn btn-ghost'}
            aria-pressed={saved}
            disabled={ids === null}
            onClick={() => void toggle(route.id)}
          >
            <Icon name={saved ? 'check' : 'plus'} />
            {t(saved ? 'routes.saved' : 'routes.save')}
          </button>
        ) : null}
      </div>
      {startPoint ? (
        <div className="route-start">
          <p className="screen-note">
            {start ? `${start}. ` : null}
            {t('routes.rideItNote')}
          </p>
          <FromYou phone={phone} place={startPoint} />
          <FromYouControl
            phone={phone}
            problem={problem}
            locate={() => void locate()}
            note="route"
          />
        </div>
      ) : null}
      {summary ? <p className="screen-text">{summary}</p> : null}
      {route.kinds.length ? (
        <ul className="route-tags" aria-label={t('routes.kindsLabel')}>
          {route.kinds.map((kind) => (
            <li key={kind}>{t(`routes.kinds.${kind}`)}</li>
          ))}
        </ul>
      ) : null}
      {route.routeLine && route.routeLine.length > 1 ? (
        <RouteMap line={route.routeLine} label={t('routes.mapLabel')} />
      ) : null}
      {published ? (
        <section className="route-actions" aria-labelledby="route-keep">
          <h2 className="h-m" id="route-keep">
            {t('routes.keepTitle')}
          </h2>
          {signedIn ? (
            <>
              <Link
                className="btn btn-ghost"
                to={`${paths.rideNew}?destination=${encodeURIComponent(title)}`}
              >
                <Icon name="users" />
                {t('routes.post')}
              </Link>
              {route.quest ? (
                <>
                  <p className="screen-note">
                    {t('routes.questNote', { quest: inLanguage(route.quest.title, lang) })}
                  </p>
                  <Link className="btn btn-ghost" to={questChallengePath(route.quest.id)}>
                    <Icon name="trophy" />
                    {t('routes.challenge')}
                  </Link>
                  <Link className="btn btn-ghost" to={questPath(route.quest.id)}>
                    <Icon name="flag" />
                    {t('routes.openQuest')}
                  </Link>
                </>
              ) : null}
            </>
          ) : status === 'signedOut' ? (
            <SignInFirst text={t('routes.signIn')} />
          ) : null}
          <ShareRoute routeId={route.id} title={title} />
        </section>
      ) : null}
      {route.routeLine && route.routeLine.length > 1 ? (
        <section className="route-actions">
          <DownloadGpx title={title} line={route.routeLine} />
        </section>
      ) : null}
    </SubScreen>
  )
}

/** The line as a GPX file, made on the phone, for a GPS unit or another app. */
function DownloadGpx({ title, line }: { title: string; line: [number, number][] }) {
  const { t } = useTranslation()
  function download() {
    const url = URL.createObjectURL(
      new Blob([routeGpx(title, line)], { type: 'application/gpx+xml' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = gpxFileName(title)
    document.body.append(link)
    link.click()
    link.remove()
    // After the click has handed the file over.
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <>
      <button type="button" className="btn btn-ghost" onClick={download}>
        <Icon name="download" />
        {t('routes.gpx')}
      </button>
      <p className="screen-note">{t('routes.gpxNote')}</p>
    </>
  )
}

/** The phone's share sheet with the route's link, or Copy link where there is none. */
function ShareRoute({ routeId, title }: { routeId: string; title: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  const link = routeLink(routeId, appRoot())
  const canShare = typeof navigator.share === 'function'

  async function share() {
    try {
      await navigator.share({ text: t('routes.shareText', { title, link }) })
    } catch {
      // Closed without sharing, or the phone refused: Copy link is still there.
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      toast(t('routes.copied'), { icon: 'copy' })
    } catch {
      toast(t('routes.copyFailed'), { icon: 'alert' })
    }
  }

  return (
    <>
      {canShare ? (
        <button type="button" className="btn btn-ghost" onClick={() => void share()}>
          <Icon name="share" />
          {t('routes.share')}
        </button>
      ) : null}
      <button type="button" className="btn btn-ghost" onClick={() => void copy()}>
        <Icon name="copy" />
        {t('routes.copy')}
      </button>
    </>
  )
}
