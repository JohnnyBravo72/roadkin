import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { adminCategoryPath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import type { IconName } from '../components/icons/iconNames'
import { SubScreen } from '../components/screen/SubScreen'
import { SwitchRow } from '../components/screen/SwitchRow'
import { useToast } from '../components/toast/toastContext'
import { CoverSection } from '../features/admin/CoverSection'
import { THEME_NAME_MAX, tidyTexts } from '../features/admin/quests/questFields'
import { StaffOnly } from '../features/admin/StaffOnly'
import {
  addCategory,
  allCategories,
  CATEGORY_ICONS,
  deleteCategory,
  KEPT_CATEGORIES,
  saveCategory,
  setCategoryCover,
  type Category,
  type CategoryFields,
} from '../lib/api/categories'
import { TEXT_LANGUAGES } from '../lib/api/partners'
import { useOnline } from '../pwa/useOnline'
import '../features/admin/Admin.css'

/** Admin › Pitstop categories › one, or a new one (D86): names, icon, cover, hidden, delete. */
export default function AdminCategoryScreen() {
  const { t } = useTranslation()
  const { slug = 'new' } = useParams()
  const isNew = slug === 'new'
  return (
    <SubScreen
      title={t(isNew ? 'admin.categories.new' : 'admin.categories.edit')}
      eyebrow={t('admin.categories.title')}
      fallback={paths.adminCategories}
    >
      <StaffOnly adminOnly>
        <CategoryEditor key={slug} slug={isNew ? null : slug} />
      </StaffOnly>
    </SubScreen>
  )
}

function CategoryEditor({ slug }: { slug: string | null }) {
  const { t } = useTranslation()
  const [all, setAll] = useState<Category[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void allCategories().then((result) => {
      if (!current) return
      setFailed(!result.ok)
      if (result.ok) setAll(result.value)
    })
    return () => {
      current = false
    }
  }, [attempt])

  const category = all?.find((one) => one.slug === slug) ?? null
  if (failed || (all && slug && !category)) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t(failed ? 'admin.failed' : 'admin.categories.missing')}
      </p>
    )
  }
  if (!all) {
    return (
      <p className="screen-note" aria-busy="true">
        {t('admin.loading')}
      </p>
    )
  }
  return (
    <>
      <CategoryForm category={category} all={all} />
      {category ? (
        <CoverSection
          id={category.slug}
          coverPath={category.coverPath}
          save={(image) => setCategoryCover(category.slug, image, category.coverPath)}
          onChanged={() => setAttempt((n) => n + 1)}
        />
      ) : (
        <p className="profile-note">{t('admin.categories.coverAfterSave')}</p>
      )}
    </>
  )
}

function CategoryForm({ category, all }: { category: Category | null; all: Category[] }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const navigate = useNavigate()
  const ids = useId()
  const [fields, setFields] = useState<CategoryFields>({
    name: category?.name ?? {},
    icon: category?.icon ?? 'moto',
    hidden: category?.hidden ?? false,
  })
  const [error, setError] = useState<'name' | 'hasPartners' | 'failed' | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const languageName = new Intl.DisplayNames([i18n.language], { type: 'language' })
  const kept = category !== null && KEPT_CATEGORIES.includes(category.slug)
  const set = (change: Partial<CategoryFields>) => setFields((last) => ({ ...last, ...change }))

  async function save(event: FormEvent) {
    event.preventDefault()
    const tidy = { ...fields, name: tidyTexts(fields.name) }
    if (!tidy.name.en || !tidy.name.lv) return setError('name')
    setBusy(true)
    setError(null)
    const result = category ? await saveCategory(category.slug, tidy) : await addCategory(tidy, all)
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(t('admin.categories.saved'))
    // A new one opens as itself, ready for its cover.
    void navigate(
      category || !result.value ? paths.adminCategories : adminCategoryPath(result.value),
      { replace: true },
    )
  }

  async function remove() {
    if (!category) return
    if (!confirming) return setConfirming(true)
    setBusy(true)
    setConfirming(false)
    const result = await deleteCategory(category.slug)
    setBusy(false)
    if (!result.ok) return setError('failed')
    if (result.value === 'hasPartners') return setError('hasPartners')
    toast(t('admin.categories.deleted'))
    void navigate(paths.adminCategories, { replace: true })
  }

  return (
    <form className="profile-form" noValidate onSubmit={(event) => void save(event)}>
      {TEXT_LANGUAGES.map((lang) => (
        <div className="profile-field" key={lang}>
          <label className="profile-label" htmlFor={`${ids}-name-${lang}`}>
            {t('admin.quests.fields.themeName', { language: languageName.of(lang) })}
          </label>
          <div className="field">
            <input
              id={`${ids}-name-${lang}`}
              autoComplete="off"
              maxLength={THEME_NAME_MAX}
              value={fields.name[lang] ?? ''}
              onChange={(event) => set({ name: { ...fields.name, [lang]: event.target.value } })}
            />
          </div>
        </div>
      ))}
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-icon`}>
          {t('admin.quests.fields.icon')}
        </span>
        <div className="chips" role="group" aria-labelledby={`${ids}-icon`}>
          {CATEGORY_ICONS.map((icon) => (
            <button
              key={icon}
              type="button"
              className="chip hit"
              aria-pressed={fields.icon === icon}
              aria-label={icon}
              onClick={() => set({ icon })}
            >
              <Icon name={icon as IconName} />
            </button>
          ))}
        </div>
      </div>
      <div className="card card--flush">
        <SwitchRow
          label={t('admin.categories.hidden')}
          hint={t(kept ? 'admin.categories.hiddenKept' : 'admin.categories.hiddenHint')}
          checked={fields.hidden}
          disabled={busy}
          onChange={(hidden) => set({ hidden })}
        />
      </div>
      {category?.osmKind ? <p className="profile-note">{t('admin.categories.osm')}</p> : null}
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(
            error === 'failed'
              ? 'admin.partners.errors.failed'
              : error === 'name'
                ? 'admin.quests.errors.name'
                : 'admin.categories.hasPartners',
          )}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online}>
        {t('admin.categories.save')}
      </button>
      {category && !kept ? (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => void remove()}
        >
          {t(confirming ? 'admin.partners.confirmDelete' : 'admin.categories.delete')}
        </button>
      ) : null}
    </form>
  )
}
