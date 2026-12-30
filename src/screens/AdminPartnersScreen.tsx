import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { adminPartnerPath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { StaffOnly } from '../features/admin/StaffOnly'
import { allCategories, type Category } from '../lib/api/categories'
import { adminPartners, type Partner } from '../lib/api/partners'
import { inLanguage } from '../features/quests/questText'
import '../features/admin/Admin.css'

/** Admin › Partners (M9 task 1, RK-189): every partner, by name, and Add partner. Admins only. */
export default function AdminPartnersScreen() {
  const { t } = useTranslation()
  return (
    <SubScreen title={t('admin.partners.title')} eyebrow={t('admin.title')} fallback={paths.admin}>
      <StaffOnly adminOnly>
        <PartnerList />
      </StaffOnly>
    </SubScreen>
  )
}

function PartnerList() {
  const { t, i18n } = useTranslation()
  const [categories, setCategories] = useState<Category[]>([])
  const [partners, setPartners] = useState<Partner[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void allCategories().then((result) => current && result.ok && setCategories(result.value))
    void adminPartners().then((result) => {
      if (!current) return
      setFailed(!result.ok)
      if (result.ok) setPartners(result.value)
    })
    return () => {
      current = false
    }
  }, [attempt])

  return (
    <>
      <Link to={adminPartnerPath('new')} className="btn btn-primary">
        {t('admin.partners.add')}
      </Link>
      {failed ? (
        <>
          <p className="form-msg" role="alert">
            <Icon name="alert" />
            {t('admin.failed')}
          </p>
          <button type="button" className="btn btn-ghost" onClick={() => setAttempt((n) => n + 1)}>
            {t('admin.retry')}
          </button>
        </>
      ) : null}
      {!partners && !failed ? (
        <p className="screen-note" aria-busy="true">
          {t('admin.loading')}
        </p>
      ) : null}
      {partners?.length === 0 ? <p className="screen-note">{t('admin.partners.empty')}</p> : null}
      {partners?.length ? (
        <ul className="card card--flush row-list">
          {partners.map((partner) => (
            <li key={partner.id}>
              <Link to={adminPartnerPath(partner.id)} className="admin-partner">
                <b>{partner.name}</b>
                <small>
                  {inLanguage(
                    categories.find((one) => one.slug === partner.category)?.name,
                    i18n.language,
                  ) || partner.category}{' '}
                  · {t(`partners.statuses.${partner.status}`)}
                  {partner.testersOnly ? ` · ${t('admin.testersOnly.label')}` : ''}
                </small>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  )
}
