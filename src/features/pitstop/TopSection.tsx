import { Fragment, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { questPath, routePath, topPath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useAuth } from '../auth/authContext'
import { Avatar } from '../profile/Avatar'
import { inLanguage } from '../quests/questText'
import { FinishRoute } from './PitstopArt'
import { useTopBikers, useTopQuests, useTopRoutes } from './useTop'
import '../../components/cover/Cover.css'
import './Pitstop.css'

type List = 'quests' | 'routes' | 'bikers'
const LISTS: List[] = ['quests', 'routes', 'bikers']

/** Whether a name would break inside a word or run over three lines on a step, at 360 px. */
function tooLong(name: string, entries: number): boolean {
  const [word, all] = entries === 2 ? [16, 40] : [11, 26]
  return name.length > all || name.split(/\s+/).some((part) => part.length > word)
}

interface Step {
  key: string
  place: number
  name: string
  count: string
  picture: ReactNode
  to: string | null
}

/**
 * Pitstop's Top (M12 task 2, part 2; RK-194, D61) as a podium (visual refresh, 28 Dec 2026): the
 * first three of Quests (completions in 30 days), Routes (saves in 30 days) or Riders (the rider
 * and their friends this month), chosen with a chip, and the whole list one tap away. Only the list
 * shown is asked for. A place, a name and a count: never km or time (RK-150).
 */
export function TopSection() {
  const { t } = useTranslation()
  const [list, setList] = useState<List>('quests')
  const card = useRef<HTMLDivElement>(null)
  // As high as the list before, until the next one is there: nothing below jumps up and back.
  const [height, setHeight] = useState<number>()
  return (
    <section className="hub-section" aria-labelledby="pitstop-top">
      <h2 className="h-m" id="pitstop-top">
        {t('pitstop.top.title')}
      </h2>
      <div className="chips" role="group" aria-labelledby="pitstop-top">
        {LISTS.map((one) => (
          <button
            key={one}
            type="button"
            className="chip hit"
            aria-pressed={list === one}
            onClick={() => {
              setHeight(card.current?.offsetHeight)
              setList(one)
            }}
          >
            {t(`pitstop.top.${one}`)}
          </button>
        ))}
      </div>
      <div
        ref={card}
        className="card podium-card"
        style={{ '--podium-height': height && `${height}px` } as CSSProperties}
      >
        <p className="screen-note">{t(`pitstop.top.${list}Hint`)}</p>
        <Podium key={list} list={list} />
      </div>
    </section>
  )
}

function Podium({ list }: { list: List }) {
  const { t, i18n } = useTranslation()
  const { status } = useAuth()
  const language = i18n.language
  const signedOut = list === 'bikers' && status === 'signedOut'
  const quests = useTopQuests(list === 'quests')
  const routes = useTopRoutes(list === 'routes')
  const bikers = useTopBikers(list === 'bikers' && status === 'signedIn')
  const failed = quests.error !== null || routes.error !== null || bikers.error !== null
  const steps: Step[] | undefined = (
    list === 'quests'
      ? quests.value?.map((row) => ({
          key: row.questId,
          place: row.place,
          name: inLanguage(row.title, language),
          count: t('pitstop.top.completions', { count: row.completions }),
          picture: <Icon name="flag" />,
          to: questPath(row.questId),
        }))
      : list === 'routes'
        ? routes.value?.map((row) => ({
            key: row.routeId,
            place: row.place,
            name: inLanguage(row.title, language),
            count: t('pitstop.top.saves', { count: row.saves }),
            picture: <Icon name="route" />,
            to: routePath(row.routeId),
          }))
        : bikers.value?.map((row) => ({
            key: row.riderId,
            place: row.place,
            name: row.me ? t('pitstop.top.you') : (row.displayName ?? t('kin.aRider')),
            count: t('pitstop.top.questCount', { count: row.quests }),
            picture: <Avatar path={row.avatarPath} />,
            to: null,
          }))
  )?.slice(0, 3)

  const all = (
    <Link to={topPath(list)} className="podium-card__all">
      {t('pitstop.top.seeAll')}
      <Icon name="next" />
    </Link>
  )
  if (signedOut) {
    return (
      <>
        <p className="podium-card__say">{t('pitstop.top.signIn')}</p>
        {all}
      </>
    )
  }
  if (failed) {
    return (
      <>
        {' '}
        <p className="form-msg podium-card__say" role="alert">
          <Icon name="alert" />
          {t('pitstop.category.failed')}
        </p>
        {all}
      </>
    )
  }
  if (!steps) {
    return (
      // Not the same link as the ready card's: that one is somewhere else, it hasn't moved.
      <Fragment key="wait">
        <div className="podium-wait" aria-busy="true">
          <span className="visually-hidden">{t('pitstop.category.loading')}</span>
          <span className="placeholder-line" />
          <span className="placeholder-line" />
        </div>
        {all}
      </Fragment>
    )
  }
  if (steps.length === 0) {
    return (
      <div className="podium-none">
        <FinishRoute />
        <p>{t(`pitstop.top.${list}None`)}</p>
      </div>
    )
  }
  // One entry has nobody to stand beside, and a long name needs the width: rows instead of steps.
  const rows = steps.length === 1 || steps.some((step) => tooLong(step.name, steps.length))
  return (
    <>
      <ol className={rows ? 'podium is-rows' : `podium is-${steps.length}`}>
        {steps.map((step) => {
          const content = (
            <>
              <span className="podium__picture">{step.picture}</span>
              <span className="podium__text">
                <b className="podium__name">{step.name}</b>
                <span className="podium__count num">{step.count}</span>
              </span>
              <span className="podium__block">{step.place}</span>
            </>
          )
          return (
            <li key={step.key} className={`podium__step place-${Math.min(step.place, 3)}`}>
              {step.to ? <Link to={step.to}>{content}</Link> : <div>{content}</div>}
            </li>
          )
        })}
      </ol>
      {all}
    </>
  )
}
