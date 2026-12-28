import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { adminOfficialChallengePath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { StaffOnly } from '../features/admin/StaffOnly'
import { adminOfficialChallenges, type OfficialChallenge } from '../lib/api/officialChallenges'
import '../features/admin/Admin.css'

/** Admin › Challenges (M11 task 3): official and monthly challenges, the latest first. Admins only. */
export default function AdminOfficialChallengesScreen() {
  const { t } = useTranslation()
  return (
    <SubScreen title={t('admin.official.title')} eyebrow={t('admin.title')} fallback={paths.admin}>
      <StaffOnly adminOnly>
        <OfficialList />
      </StaffOnly>
    </SubScreen>
  )
}

function OfficialList() {
  const { t, i18n } = useTranslation()
  const [list, setList] = useState<OfficialChallenge[] | null>(null)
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
    void adminOfficialChallenges().then((result) => {
      if (!current) return
      if (result.ok) setList(result.value)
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
  if (!list) {
    return (
      <p className="screen-note" aria-busy="true">
        {t('admin.loading')}
      </p>
    )
  }
  return (
    <section className="admin-section" aria-labelledby="admin-official-list">
      <h2 className="h-m" id="admin-official-list">
        {t('admin.official.title')}
      </h2>
      <p className="screen-note">{t('admin.official.ethos')}</p>
      {list.length === 0 ? <p className="screen-note">{t('admin.official.none')}</p> : null}
      {list.length ? (
        <ul className="card card--flush row-list">
          {list.map((challenge) => (
            <li key={challenge.id}>
              <Link to={adminOfficialChallengePath(challenge.id)} className="admin-partner">
                <b>{challenge.title[lang] ?? challenge.title.en}</b>
                <small>
                  {t(`admin.badges.statuses.${challenge.status}`)} ·{' '}
                  {day.formatRange(
                    new Date(`${challenge.startsOn}T00:00:00Z`),
                    new Date(`${challenge.endsOn}T00:00:00Z`),
                  )}
                </small>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <Link to={adminOfficialChallengePath('new')} className="btn btn-primary">
        {t('admin.official.add')}
      </Link>
    </section>
  )
}
