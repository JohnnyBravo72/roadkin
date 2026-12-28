import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { paths, questPath, routePath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { EmptyState } from '../components/art/EmptyState'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { Avatar } from '../features/profile/Avatar'
import { inLanguage } from '../features/quests/questText'
import type { KinApiResult } from '../lib/api/kin'
import {
  topBikers,
  topQuests,
  topRoutes,
  type TopBiker,
  type TopQuest,
  type TopRoute,
} from '../lib/api/top'
import '../features/pitstop/Pitstop.css'

/**
 * Pitstop › Top › Routes, Bikers or Quests (M12 task 2, part 2, and task 4; RK-194, D61): a place,
 * a name and how many saves, quests or completions, never km or time (RK-150) and never who saved.
 * Routes and Quests for everyone (D32); Bikers, the rider and their friends who show them their
 * quest progress, signed in only.
 */
export function PitstopTopScreen() {
  const { list } = useParams()
  const { t } = useTranslation()
  const { status } = useAuth()
  const bikers = list === 'bikers'
  const which = list === 'routes' ? 'routes' : bikers ? 'bikers' : 'quests'
  return (
    <SubScreen
      title={t(`pitstop.top.${which}Title`)}
      eyebrow={t('nav.pitstop')}
      intro={t(`pitstop.top.${which}Intro`)}
      fallback={paths.pitstop}
    >
      {which === 'routes' ? (
        <>
          <TopList
            load={topRoutes}
            render={(row: TopRoute) => <RouteRow row={row} />}
            empty="routesNone"
          />
          <Link className="btn btn-ghost" to={paths.routes}>
            <Icon name="route" />
            {t('pitstop.top.allRoutes')}
          </Link>
        </>
      ) : !bikers ? (
        <TopList
          load={topQuests}
          render={(row: TopQuest) => <QuestRow row={row} />}
          empty="questsNone"
        />
      ) : status === 'signedIn' ? (
        <TopList
          load={topBikers}
          render={(row: TopBiker) => <BikerRow row={row} />}
          empty="bikersNone"
        />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('pitstop.top.signIn')} />
      ) : null}
    </SubScreen>
  )
}

function TopList<T extends { place: number }>({
  load,
  render,
  empty,
}: {
  load: () => Promise<KinApiResult<T[]>>
  render: (row: T) => ReactNode
  empty: 'routesNone' | 'questsNone' | 'bikersNone'
}) {
  const { t } = useTranslation()
  const [rows, setRows] = useState<T[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    void load().then((result) => {
      if (!current) return
      setFailed(!result.ok)
      if (result.ok) setRows(result.value)
    })
    return () => {
      current = false
    }
  }, [load])

  if (failed) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('pitstop.category.failed')}
      </p>
    )
  }
  if (!rows) {
    return (
      <p className="screen-note" aria-busy="true">
        {t('pitstop.category.loading')}
      </p>
    )
  }
  if (rows.length === 0) {
    return <EmptyState icon="trophy" text={t(`pitstop.top.${empty}`)} />
  }
  return (
    <ol className="card card--flush row-list top-list">
      {rows.map((row, index) => (
        <li key={index}>{render(row)}</li>
      ))}
    </ol>
  )
}

function Place({ place }: { place: number }) {
  return <span className="top-list__place num">{place}</span>
}

function QuestRow({ row }: { row: TopQuest }) {
  const { t, i18n } = useTranslation()
  return (
    <Link to={questPath(row.questId)} className="row-link top-list__row">
      <Place place={row.place} />
      <span className="row-link__label">{inLanguage(row.title, i18n.language)}</span>
      <span className="row-link__value num">
        {t('pitstop.top.completions', { count: row.completions })}
      </span>
      <Icon name="next" className="row-link__chevron" />
    </Link>
  )
}

function RouteRow({ row }: { row: TopRoute }) {
  const { t, i18n } = useTranslation()
  return (
    <Link to={routePath(row.routeId)} className="row-link top-list__row">
      <Place place={row.place} />
      <span className="row-link__label">{inLanguage(row.title, i18n.language)}</span>
      <span className="row-link__value num">{t('pitstop.top.saves', { count: row.saves })}</span>
      <Icon name="next" className="row-link__chevron" />
    </Link>
  )
}

function BikerRow({ row }: { row: TopBiker }) {
  const { t } = useTranslation()
  return (
    <div className={row.me ? 'top-list__row top-list__row--me' : 'top-list__row'}>
      <Place place={row.place} />
      <Avatar path={row.avatarPath} />
      <span className="row-link__label">
        {row.me ? t('pitstop.top.you') : (row.displayName ?? t('kin.aRider'))}
      </span>
      <span className="row-link__value num">
        {t('pitstop.top.questCount', { count: row.quests })}
      </span>
    </div>
  )
}
