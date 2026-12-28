import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { adminBadgePath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import type { IconName } from '../components/icons/iconNames'
import { SubScreen } from '../components/screen/SubScreen'
import { StaffOnly } from '../features/admin/StaffOnly'
import { adminBadges, BADGE_CATEGORIES, type Badge } from '../lib/api/badges'
import '../features/admin/Admin.css'

/** Admin › Badges (M11 task 1): limited editions first, then each category. Admins only. */
export default function AdminBadgesScreen() {
  const { t } = useTranslation()
  return (
    <SubScreen title={t('admin.badges.title')} eyebrow={t('admin.title')} fallback={paths.admin}>
      <StaffOnly adminOnly>
        <BadgeLists />
      </StaffOnly>
    </SubScreen>
  )
}

function BadgeLists() {
  const { t, i18n } = useTranslation()
  const [badges, setBadges] = useState<Badge[] | null>(null)
  const [failed, setFailed] = useState(false)
  const lang = i18n.language as 'en' | 'lv' | 'ru'
  const day = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })

  useEffect(() => {
    let current = true
    void adminBadges().then((result) => {
      if (!current) return
      if (result.ok) setBadges(result.value)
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
  if (!badges) {
    return (
      <p className="screen-note" aria-busy="true">
        {t('admin.loading')}
      </p>
    )
  }

  const row = (badge: Badge) => (
    <li key={badge.id}>
      <Link to={adminBadgePath(badge.id)} className="admin-partner">
        <b>
          <Icon name={badge.icon as IconName} /> {badge.name[lang] ?? badge.name.en}
        </b>
        <small>
          {t(`admin.badges.statuses.${badge.status}`)}
          {badge.startsOn && badge.endsOn
            ? ` · ${day.formatRange(new Date(`${badge.startsOn}T00:00:00Z`), new Date(`${badge.endsOn}T00:00:00Z`))}`
            : ''}
          {badge.points > 0 ? ` · ${t('admin.badges.pointsShort', { count: badge.points })}` : ''}
        </small>
      </Link>
    </li>
  )
  const limited = badges.filter((badge) => badge.startsOn)
  const groups = [
    { key: 'limited', title: t('admin.badges.limited'), list: limited },
    ...BADGE_CATEGORIES.map((category) => ({
      key: category,
      title: t(`admin.badges.categories.${category}`),
      list: badges.filter((badge) => !badge.startsOn && badge.category === category),
    })),
  ].filter((group) => group.list.length > 0)

  return (
    <section className="admin-section" aria-labelledby="admin-badge-list">
      <h2 className="h-m" id="admin-badge-list">
        {t('admin.badges.title')}
      </h2>
      <p className="screen-note">{t('admin.badges.ethos')}</p>
      {badges.length === 0 ? <p className="screen-note">{t('admin.badges.none')}</p> : null}
      {groups.map((group) => (
        <div key={group.key} className="admin-section">
          <h3 className="eyebrow">{group.title}</h3>
          <ul className="card card--flush row-list">{group.list.map(row)}</ul>
        </div>
      ))}
      <Link to={adminBadgePath('new')} className="btn btn-primary">
        {t('admin.badges.add')}
      </Link>
    </section>
  )
}
