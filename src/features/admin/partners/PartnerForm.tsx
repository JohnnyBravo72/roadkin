import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../../components/icons/Icon'
import { SwitchRow } from '../../../components/screen/SwitchRow'
import { useToast } from '../../../components/toast/toastContext'
import {
  deletePartner,
  PARTNER_LANGUAGES,
  PARTNER_STATUSES,
  savePartner,
  TEXT_LANGUAGES,
  type Partner,
  type PartnerFields,
} from '../../../lib/api/partners'
import { allCategories, type Category } from '../../../lib/api/categories'
import { useOnline } from '../../../pwa/useOnline'
import {
  DESCRIPTION_MAX,
  NAME_MAX,
  partnerError,
  tidyPartner,
  type PartnerFieldError,
} from './partnerFields'
import { inLanguage } from '../../quests/questText'
import { TestersOnlySwitch } from '../TestersOnlySwitch'
import { PartnerLogo } from './PartnerLogo'
import { PartnerPlaces } from './PartnerPlaces'

const EMPTY: PartnerFields = {
  // The first category, once they are read.
  category: '',
  name: '',
  description: {},
  website: null,
  phone: null,
  email: null,
  languages: [],
  status: 'draft',
  sponsored: false,
  testersOnly: false,
}

/** The fields the form saves: the logo is saved on its own (PartnerLogo). */
function fieldsOf(partner: Partner): PartnerFields {
  const { category, name, description, website, phone, email, languages, status } = partner
  const { sponsored, testersOnly } = partner
  return {
    category,
    name,
    description,
    website,
    phone,
    email,
    languages,
    status,
    sponsored,
    testersOnly,
  }
}

/**
 * A partner's own details (M9 task 1, part 2a): category, name, texts in English, Latvian and
 * Russian, contacts, the languages spoken there, whether it is published and, once saved, the
 * logo and its places (part 2b).
 */
export function PartnerForm({
  partner,
  onSaved,
  onDeleted,
}: {
  partner: Partner | null
  onSaved: () => void
  onDeleted: () => void
}) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const ids = useId()
  const [fields, setFields] = useState<PartnerFields>(partner ? fieldsOf(partner) : EMPTY)
  const [error, setError] = useState<PartnerFieldError | 'failed' | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [logoPath, setLogoPath] = useState(partner?.logoPath ?? null)
  const set = (change: Partial<PartnerFields>) => setFields((last) => ({ ...last, ...change }))
  const [categories, setCategories] = useState<Category[]>([])
  useEffect(() => {
    let current = true
    void allCategories().then((result) => {
      if (!current || !result.ok) return
      setCategories(result.value)
      setFields((last) => ({ ...last, category: last.category || (result.value[0]?.slug ?? '') }))
    })
    return () => {
      current = false
    }
  }, [])
  const languageName = new Intl.DisplayNames([i18n.language], { type: 'language' })

  async function save(event: FormEvent) {
    event.preventDefault()
    const tidy = tidyPartner(fields)
    const wrong = partnerError(tidy)
    if (wrong) return setError(wrong)
    setBusy(true)
    setError(null)
    const result = await savePartner(partner?.id ?? null, tidy)
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(t('admin.partners.saved'))
    onSaved()
  }

  async function remove() {
    if (!partner) return
    if (!confirming) return setConfirming(true)
    setBusy(true)
    const result = await deletePartner({ ...partner, logoPath })
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(t('admin.partners.deleted', { name: partner.name }))
    onDeleted()
  }

  const input = (
    key: 'name' | 'website' | 'phone' | 'email',
    options: { max?: number; type?: string; inputMode?: 'tel' | 'email' | 'url' } = {},
  ) => (
    <div className="profile-field">
      <label className="profile-label" htmlFor={`${ids}-${key}`}>
        {t(`admin.partners.fields.${key}`)}
      </label>
      <div className="field">
        <input
          id={`${ids}-${key}`}
          type={options.type ?? 'text'}
          inputMode={options.inputMode}
          maxLength={options.max}
          autoComplete="off"
          value={fields[key] ?? ''}
          onChange={(event) => set({ [key]: event.target.value })}
        />
      </div>
    </div>
  )

  return (
    <form className="profile-form" noValidate onSubmit={(event) => void save(event)}>
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-category`}>
          {t('admin.partners.fields.category')}
        </span>
        <div className="chips" role="group" aria-labelledby={`${ids}-category`}>
          {categories.map((category) => (
            <button
              key={category.slug}
              type="button"
              className="chip hit"
              aria-pressed={fields.category === category.slug}
              onClick={() => set({ category: category.slug })}
            >
              {inLanguage(category.name, i18n.language)}
            </button>
          ))}
        </div>
      </div>
      {input('name', { max: NAME_MAX })}
      {partner ? (
        <PartnerLogo
          partnerId={partner.id}
          name={partner.name}
          path={logoPath}
          onChange={setLogoPath}
        />
      ) : (
        <p className="profile-note">{t('admin.partners.logoAfterSave')}</p>
      )}
      {TEXT_LANGUAGES.map((lang) => (
        <div className="profile-field" key={lang}>
          <label className="profile-label" htmlFor={`${ids}-text-${lang}`}>
            {t('admin.partners.fields.description', { language: languageName.of(lang) })}
          </label>
          <textarea
            id={`${ids}-text-${lang}`}
            className="ride-note"
            maxLength={DESCRIPTION_MAX}
            value={fields.description[lang] ?? ''}
            onChange={(event) =>
              set({ description: { ...fields.description, [lang]: event.target.value } })
            }
          />
        </div>
      ))}
      {partner ? <PartnerPlaces partnerId={partner.id} /> : null}
      {input('website', { type: 'url', inputMode: 'url' })}
      {input('phone', { type: 'tel', inputMode: 'tel' })}
      {input('email', { type: 'email', inputMode: 'email' })}
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-languages`}>
          {t('admin.partners.fields.languages')}
        </span>
        <div className="chips" role="group" aria-labelledby={`${ids}-languages`}>
          {PARTNER_LANGUAGES.map((lang) => {
            const on = fields.languages.includes(lang)
            return (
              <button
                key={lang}
                type="button"
                className="chip hit"
                aria-pressed={on}
                onClick={() =>
                  set({
                    languages: on
                      ? fields.languages.filter((other) => other !== lang)
                      : [...fields.languages, lang],
                  })
                }
              >
                {languageName.of(lang)}
              </button>
            )
          })}
        </div>
      </div>
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-status`}>
          {t('admin.partners.fields.status')}
        </span>
        <div className="chips" role="group" aria-labelledby={`${ids}-status`}>
          {PARTNER_STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              className="chip hit"
              aria-pressed={fields.status === status}
              onClick={() => set({ status })}
            >
              {t(`partners.statuses.${status}`)}
            </button>
          ))}
        </div>
        <p className="profile-note">{t('admin.partners.statusNote')}</p>
      </div>
      <div className="card card--flush">
        <SwitchRow
          label={t('admin.partners.fields.sponsored')}
          hint={t('admin.partners.sponsoredHint')}
          checked={fields.sponsored}
          disabled={busy}
          onChange={(sponsored) => set({ sponsored })}
        />
      </div>
      <TestersOnlySwitch
        checked={fields.testersOnly}
        disabled={busy}
        onChange={(testersOnly) => set({ testersOnly })}
      />
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`admin.partners.errors.${error}`)}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online}>
        {t('admin.partners.save')}
      </button>
      {partner ? (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => void remove()}
        >
          {t(confirming ? 'admin.partners.confirmDelete' : 'admin.partners.delete')}
        </button>
      ) : null}
    </form>
  )
}
