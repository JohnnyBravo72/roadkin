import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { groupsTabPath, kinTabPath, paths } from '../../app/paths'
import { EmptyState } from '../../components/art/EmptyState'
import { Icon } from '../../components/icons/Icon'
import type { IconName } from '../../components/icons/iconNames'
import { useSheet } from '../../components/sheet/sheetContext'
import {
  BADGE_CATEGORIES,
  markBadgesSeen,
  myBadges,
  type BadgeRule,
  type MyBadge,
} from '../../lib/api/badges'
import { peekKept, putKept } from '../../lib/kept/kept'
import { limitedState } from './badgeState'
import './Badges.css'

const KEY = 'badges'

type Lang = 'en' | 'lv' | 'ru'

/** Where "Show me how" goes for what a badge counts. */
const HOW_PATHS: Record<BadgeRule, string> = {
  quests: paths.quest,
  quest: paths.quest,
  theme: paths.quest,
  checkins: paths.quest,
  km: paths.ride,
  bikes: paths.garage,
  service_items: paths.garage,
  friends: kinTabPath('find'),
  ride_outs_joined: paths.ride,
  ride_outs_led: paths.ride,
  groups: groupsTabPath('find'),
  challenge: paths.questChallenges,
}

/**
 * Progress › Awards (M11 task 1, RK-182, RK-230): every badge, earned or how far, limited editions
 * first; a badge's sheet says how to earn it. Badges earned since the last look show once, as the
 * "New badge" moment, here only: never as an interruption elsewhere (riding mode).
 */
export function BadgesSection() {
  const { t, i18n } = useTranslation()
  const [badges, setBadges] = useState<MyBadge[] | null>(() => peekKept<MyBadge[]>(KEY) ?? null)
  const [failed, setFailed] = useState(false)
  const sheet = useSheet()
  const shown = useRef(false)
  const lang = i18n.language as Lang

  useEffect(() => {
    let current = true
    void myBadges().then((result) => {
      if (!current) return
      if (!result.ok) return setFailed(peekKept(KEY) === undefined)
      putKept(KEY, 'visit', result.value)
      setBadges(result.value)
      const fresh = result.value.filter((badge) => badge.earnedAt && !badge.seenAt)
      if (fresh.length === 0 || shown.current) return
      // Shown once: marked seen as it opens, so it never comes back, whatever closes it.
      shown.current = true
      sheet.open(<NewBadges badges={fresh} />, {
        label: t('badges.new', { count: fresh.length }),
      })
      void markBadgesSeen()
    })
    return () => {
      current = false
    }
  }, [sheet, t])

  if (failed) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('badges.failed')}
      </p>
    )
  }
  if (!badges) {
    return (
      <p className="screen-note" aria-busy="true">
        {t('badges.loading')}
      </p>
    )
  }

  const earned = badges.filter((badge) => badge.earnedAt).length
  const limited = badges.filter((badge) => badge.startsOn)
  const groups = BADGE_CATEGORIES.map((category) => ({
    category,
    list: badges.filter((badge) => !badge.startsOn && badge.category === category),
  })).filter((group) => group.list.length > 0)
  const tile = (badge: MyBadge) => (
    <li key={badge.id}>
      <button
        type="button"
        className="badge-tile"
        onClick={() =>
          sheet.open(<BadgeDetail badge={badge} />, {
            label: badge.name[lang] ?? badge.name.en ?? t('badges.title'),
          })
        }
      >
        <Medal badge={badge} />
        <b>{badge.name[lang] ?? badge.name.en}</b>
        <small>
          <BadgeStatus badge={badge} short />
        </small>
      </button>
    </li>
  )

  return (
    <section className="badges" aria-labelledby="badges-title">
      <h2 className="h-m" id="badges-title">
        {t('badges.title')}
      </h2>
      {badges.length === 0 ? (
        <EmptyState art="trophy" text={t('badges.none')} />
      ) : (
        <p className="screen-note">{t('badges.earned', { count: earned, total: badges.length })}</p>
      )}
      {limited.length ? (
        <div className="badges-group">
          <h3 className="eyebrow">{t('badges.limited')}</h3>
          <ul className="badges-grid">{limited.map(tile)}</ul>
        </div>
      ) : null}
      {groups.map((group) => (
        <div className="badges-group" key={group.category}>
          <h3 className="eyebrow">{t(`badges.categories.${group.category}`)}</h3>
          <ul className="badges-grid">{group.list.map(tile)}</ul>
        </div>
      ))}
      <p className="card badges-ethos">
        <Icon name="check" />
        <span>{t('badges.ethos')}</span>
      </p>
    </section>
  )
}

/** The "New badge" moment: what was earned since the last look. */
function NewBadges({ badges }: { badges: MyBadge[] }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as Lang
  return (
    <div className="badge-detail">
      <h2 className="h-l">{t('badges.new', { count: badges.length })}</h2>
      <ul className="badges-new">
        {badges.map((badge) => (
          <li key={badge.id}>
            <Medal badge={badge} large />
            <b>{badge.name[lang] ?? badge.name.en}</b>
            {badge.points > 0 ? (
              <small className="num">{t('badges.points', { count: badge.points })}</small>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Medal({ badge, large = false }: { badge: MyBadge; large?: boolean }) {
  const classes = ['medal', `is-${badge.tone}`]
  if (!badge.earnedAt) classes.push('is-locked')
  if (large) classes.push('is-large')
  return (
    <span className={classes.join(' ')} aria-hidden="true">
      <Icon name={badge.icon as IconName} />
    </span>
  )
}

/** Earned when, how far, or a limited edition's days. */
function BadgeStatus({ badge, short = false }: { badge: MyBadge; short?: boolean }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : i18n.language
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(short ? {} : { year: 'numeric' }),
  })
  const day = (iso: string) => date.format(new Date(`${iso}T12:00:00Z`))
  if (badge.earnedAt)
    return <>{t('badges.earnedOn', { date: date.format(new Date(badge.earnedAt)) })}</>
  const state = limitedState(badge)
  if (state === 'over') return <>{t('badges.over')}</>
  if (state === 'soon' && badge.startsOn)
    return <>{t('badges.soon', { date: day(badge.startsOn) })}</>
  return (
    <>
      {t(badge.rule === 'km' ? 'badges.progressKm' : 'badges.progress', {
        count: badge.progress,
        total: badge.threshold,
      })}
    </>
  )
}

function BadgeDetail({ badge }: { badge: MyBadge }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as Lang
  const locale = lang === 'en' ? 'en-GB' : lang
  const state = limitedState(badge)
  const range =
    badge.startsOn && badge.endsOn
      ? new Intl.DateTimeFormat(locale, {
          day: 'numeric',
          month: 'long',
          timeZone: 'UTC',
        }).formatRange(
          new Date(`${badge.startsOn}T00:00:00Z`),
          new Date(`${badge.endsOn}T00:00:00Z`),
        )
      : null
  const part = badge.threshold > 0 ? Math.min(1, badge.progress / badge.threshold) : 0
  return (
    <div className="badge-detail">
      <Medal badge={badge} large />
      {range ? <span className="eyebrow">{t('badges.days', { days: range })}</span> : null}
      <h2 className="h-l">{badge.name[lang] ?? badge.name.en}</h2>
      <p>{badge.how[lang] ?? badge.how.en}</p>
      {badge.points > 0 ? (
        <p className="num badge-detail__points">{t('badges.points', { count: badge.points })}</p>
      ) : null}
      {badge.earnedAt ? null : (
        <div
          className="points-level__bar badge-detail__bar"
          role="progressbar"
          aria-label={t('badges.progressLabel')}
          aria-valuemin={0}
          aria-valuemax={badge.threshold}
          aria-valuenow={badge.progress}
        >
          <span style={{ width: `${part * 100}%` }} />
        </div>
      )}
      <p className="screen-note">
        <BadgeStatus badge={badge} />
      </p>
      {badge.earnedAt || state === 'over' || state === 'soon' ? null : (
        <Link to={HOW_PATHS[badge.rule]} replace className="btn btn-ghost">
          {t('badges.showMe')}
        </Link>
      )}
    </div>
  )
}
