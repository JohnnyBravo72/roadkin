import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { adminCategoryPath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import type { IconName } from '../components/icons/iconNames'
import { SubScreen } from '../components/screen/SubScreen'
import { StaffOnly } from '../features/admin/StaffOnly'
import { inLanguage } from '../features/quests/questText'
import { allCategories, moveCategory, type Category } from '../lib/api/categories'
import { useOnline } from '../pwa/useOnline'
import '../features/admin/Admin.css'

/** Admin › Pitstop categories (D86): all of them in Pitstop's order, with Up and Down. */
export default function AdminCategoriesScreen() {
  const { t } = useTranslation()
  return (
    <SubScreen
      title={t('admin.categories.title')}
      eyebrow={t('admin.title')}
      intro={t('admin.categories.intro')}
      fallback={paths.admin}
    >
      <StaffOnly adminOnly>
        <CategoryList />
      </StaffOnly>
    </SubScreen>
  )
}

function CategoryList() {
  const { t, i18n } = useTranslation()
  const online = useOnline()
  const [categories, setCategories] = useState<Category[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void allCategories().then((result) => {
      if (!current) return
      setFailed(!result.ok)
      if (result.ok) setCategories(result.value)
    })
    return () => {
      current = false
    }
  }, [attempt])

  async function move(slug: string, up: boolean) {
    setBusy(true)
    const result = await moveCategory(slug, up)
    setBusy(false)
    setFailed(!result.ok)
    if (result.ok) setAttempt((n) => n + 1)
  }

  return (
    <>
      {failed ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('admin.failed')}
        </p>
      ) : null}
      {!categories && !failed ? (
        <p className="screen-note" aria-busy="true">
          {t('admin.loading')}
        </p>
      ) : null}
      {categories?.length ? (
        <ol className="card card--flush row-list">
          {categories.map((category, index) => {
            const name = inLanguage(category.name, i18n.language)
            return (
              <li key={category.slug} className="admin-cp">
                <Link to={adminCategoryPath(category.slug)} className="admin-partner">
                  <b>
                    <Icon name={category.icon as IconName} /> {name}
                  </b>
                  {category.hidden ? <small>{t('partners.statuses.hidden')}</small> : null}
                </Link>
                <span className="admin-cp__move">
                  <button
                    type="button"
                    className="iconbtn"
                    disabled={busy || !online || index === 0}
                    aria-label={t('admin.quests.moveUp', { name })}
                    onClick={() => void move(category.slug, true)}
                  >
                    <Icon name="back" />
                  </button>
                  <button
                    type="button"
                    className="iconbtn"
                    disabled={busy || !online || index === categories.length - 1}
                    aria-label={t('admin.quests.moveDown', { name })}
                    onClick={() => void move(category.slug, false)}
                  >
                    <Icon name="next" />
                  </button>
                </span>
              </li>
            )
          })}
        </ol>
      ) : null}
      <Link to={adminCategoryPath('new')} className="btn btn-primary">
        {t('admin.categories.add')}
      </Link>
    </>
  )
}
