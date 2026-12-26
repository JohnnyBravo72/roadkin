import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { paths, questPath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { Avatar } from '../features/profile/Avatar'
import { inLanguage } from '../features/quests/questText'
import type { KinApiResult } from '../lib/api/kin'
import { topBikers, topQuests, type TopBiker, type TopQuest } from '../lib/api/top'
import '../features/pitstop/Pitstop.css'

/**
 * Pitstop › Top › Quests or Bikers (M12 task 2, part 2; RK-194, D61): a place, a name and how many
 * completions or quests, never km or time (RK-150). Quests for everyone (D32); Bikers, the rider
 * and their friends who show them their quest progress, signed in only.
 */
export function PitstopTopScreen() {
  const { list } = useParams()
  const { t } = useTranslation()
  const { status } = useAuth()
  const bikers = list === 'bikers'
  return (
    <SubScreen
      title={t(bikers ? 'pitstop.top.bikersTitle' : 'pitstop.top.questsTitle')}
      eyebrow={t('nav.pitstop')}
      intro={t(bikers ? 'pitstop.top.bikersIntro' : 'pitstop.top.questsIntro')}
      fallback={paths.pitstop}
    >
      {!bikers ? (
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
  empty: 'questsNone' | 'bikersNone'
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
  if (rows.length === 0) return <p className="screen-text">{t(`pitstop.top.${empty}`)}</p>
  return (
    <ol className="card row-list top-list">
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
