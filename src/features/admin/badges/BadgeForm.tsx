import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../../components/icons/Icon'
import type { IconName } from '../../../components/icons/iconNames'
import { useToast } from '../../../components/toast/toastContext'
import {
  BADGE_CATEGORIES,
  BADGE_ICONS,
  BADGE_RULES,
  BADGE_STATUSES,
  BADGE_TONES,
  deleteBadge,
  saveBadge,
  type Badge,
  type BadgeFields,
} from '../../../lib/api/badges'
import { TEXT_LANGUAGES } from '../../../lib/api/partners'
import { adminQuests, adminQuestThemes, type Quest, type QuestTheme } from '../../../lib/api/quests'
import { useOnline } from '../../../pwa/useOnline'
import { tidyTexts } from '../quests/questFields'
import {
  BADGE_HOW_MAX,
  BADGE_NAME_MAX,
  badgeError,
  lockedOnceLive,
  mayPay,
  type BadgeFieldError,
} from './badgeFields'

const EMPTY: BadgeFields = {
  slug: '',
  category: 'quests',
  name: {},
  how: {},
  icon: 'trophy',
  tone: 'sun',
  rule: 'quests',
  threshold: 1,
  questId: null,
  themeId: null,
  points: 0,
  startsOn: null,
  endsOn: null,
  position: 0,
  status: 'draft',
}

type FormError = BadgeFieldError | 'taken' | 'locked' | 'failed'

/**
 * A badge (M11 task 1): its words in three languages, its medal, what earns it and what it pays,
 * and a limited edition's days. Once published, what earns it and what it pays are shown, not
 * changed: the database keeps them (badges_guard).
 */
export function BadgeForm({
  badge,
  onSaved,
  onDeleted,
}: {
  badge: Badge | null
  onSaved: () => void
  onDeleted: () => void
}) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const ids = useId()
  const [fields, setFields] = useState<BadgeFields>(badge ?? EMPTY)
  const [error, setError] = useState<FormError | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [quests, setQuests] = useState<Quest[]>([])
  const [themes, setThemes] = useState<QuestTheme[]>([])
  const languageName = new Intl.DisplayNames([i18n.language], { type: 'language' })
  const lang = i18n.language as 'en' | 'lv' | 'ru'
  const fixed = lockedOnceLive(badge?.status ?? null)
  const set = (change: Partial<BadgeFields>) => setFields((current) => ({ ...current, ...change }))

  useEffect(() => {
    let current = true
    void Promise.all([adminQuests(), adminQuestThemes()]).then(([questList, themeList]) => {
      if (!current) return
      if (questList.ok) setQuests(questList.value.filter((quest) => quest.status !== 'archived'))
      if (themeList.ok) setThemes(themeList.value)
    })
    return () => {
      current = false
    }
  }, [])

  async function save(event: FormEvent) {
    event.preventDefault()
    const tidy = {
      ...fields,
      slug: fields.slug.trim(),
      name: tidyTexts(fields.name),
      how: tidyTexts(fields.how),
    }
    const wrong = badgeError(tidy)
    if (wrong) return setError(wrong)
    setBusy(true)
    setError(null)
    const result = await saveBadge(badge?.id ?? null, tidy)
    setBusy(false)
    if (!result.ok) return setError('failed')
    if (result.value !== 'saved') return setError(result.value)
    toast(t('admin.badges.saved'))
    onSaved()
  }

  async function remove() {
    if (!badge) return
    if (!confirming) return setConfirming(true)
    setBusy(true)
    const result = await deleteBadge(badge.id)
    setBusy(false)
    if (!result.ok) return setError('failed')
    if (result.value === 'locked') return setError('locked')
    toast(t('admin.badges.deleted'))
    onDeleted()
  }

  const chips = <T extends string>(
    label: 'category' | 'tone' | 'status',
    values: readonly T[],
    value: T,
    pick: (value: T) => void,
    text: (value: T) => string,
    disabled: (value: T) => boolean = () => false,
  ) => (
    <div className="profile-field">
      <span className="profile-label" id={`${ids}-${label}`}>
        {t(`admin.badges.fields.${label}`)}
      </span>
      <div className="chips" role="group" aria-labelledby={`${ids}-${label}`}>
        {values.map((option) => (
          <button
            key={option}
            type="button"
            className="chip hit"
            aria-pressed={value === option}
            disabled={disabled(option)}
            onClick={() => pick(option)}
          >
            {label === 'tone' ? (
              <span className={`badge-swatch is-${option}`} aria-hidden="true" />
            ) : null}
            {text(option)}
          </button>
        ))}
      </div>
    </div>
  )

  const textFields = (key: 'name' | 'how', max: number) =>
    TEXT_LANGUAGES.map((code) => (
      <div className="profile-field" key={`${key}-${code}`}>
        <label className="profile-label" htmlFor={`${ids}-${key}-${code}`}>
          {t(`admin.badges.fields.${key}`, { language: languageName.of(code) })}
        </label>
        {key === 'name' ? (
          <div className="field">
            <input
              id={`${ids}-${key}-${code}`}
              autoComplete="off"
              maxLength={max}
              value={fields[key][code] ?? ''}
              onChange={(event) => set({ [key]: { ...fields[key], [code]: event.target.value } })}
            />
          </div>
        ) : (
          <textarea
            id={`${ids}-${key}-${code}`}
            className="ride-note"
            maxLength={max}
            value={fields[key][code] ?? ''}
            onChange={(event) => set({ [key]: { ...fields[key], [code]: event.target.value } })}
          />
        )}
      </div>
    ))

  return (
    <form className="profile-form" noValidate onSubmit={(event) => void save(event)}>
      <p className="profile-note">{t('admin.badges.ethos')}</p>
      {fixed ? <p className="profile-note">{t('admin.badges.lockedNote')}</p> : null}
      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-slug`}>
          {t('admin.badges.fields.slug')}
        </label>
        <div className="field">
          <input
            id={`${ids}-slug`}
            autoComplete="off"
            maxLength={40}
            disabled={fixed}
            value={fields.slug}
            onChange={(event) => set({ slug: event.target.value })}
          />
        </div>
        <p className="profile-note">{t('admin.badges.slugNote')}</p>
      </div>
      {chips(
        'category',
        BADGE_CATEGORIES,
        fields.category,
        (category) => set({ category }),
        (category) => t(`admin.badges.categories.${category}`),
      )}
      {textFields('name', BADGE_NAME_MAX)}
      {textFields('how', BADGE_HOW_MAX)}
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-icon`}>
          {t('admin.badges.fields.icon')}
        </span>
        <div className="chips" role="group" aria-labelledby={`${ids}-icon`}>
          {BADGE_ICONS.map((icon) => (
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
      {chips(
        'tone',
        BADGE_TONES,
        fields.tone,
        (tone) => set({ tone }),
        (tone) => t(`admin.badges.tones.${tone}`),
      )}
      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-rule`}>
          {t('admin.badges.fields.rule')}
        </label>
        <div className="field">
          <select
            id={`${ids}-rule`}
            value={fields.rule}
            disabled={fixed}
            onChange={(event) => {
              const rule = event.target.value as BadgeFields['rule']
              set({ rule, points: mayPay(rule) ? fields.points : 0 })
            }}
          >
            {BADGE_RULES.map((rule) => (
              <option key={rule} value={rule}>
                {t(`admin.badges.rules.${rule}`)}
              </option>
            ))}
          </select>
        </div>
        {fields.rule === 'km' ? <p className="profile-note">{t('admin.badges.kmNote')}</p> : null}
      </div>
      {fields.rule === 'quest' ? (
        <div className="profile-field">
          <label className="profile-label" htmlFor={`${ids}-quest`}>
            {t('admin.badges.fields.quest')}
          </label>
          <div className="field">
            <select
              id={`${ids}-quest`}
              value={fields.questId ?? ''}
              disabled={fixed}
              onChange={(event) => set({ questId: event.target.value || null })}
            >
              <option value="">{t('admin.badges.pickQuest')}</option>
              {quests.map((quest) => (
                <option key={quest.id} value={quest.id}>
                  {quest.title[lang] ?? quest.title.en ?? t('admin.quests.untitled')}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : (
        <div className="profile-field">
          <label className="profile-label" htmlFor={`${ids}-threshold`}>
            {t(fields.rule === 'km' ? 'admin.badges.fields.km' : 'admin.badges.fields.threshold')}
          </label>
          <div className="field">
            <input
              id={`${ids}-threshold`}
              inputMode="numeric"
              disabled={fixed}
              value={String(fields.threshold)}
              onChange={(event) =>
                set({ threshold: Number(event.target.value.replace(/\D/g, '')) })
              }
            />
          </div>
        </div>
      )}
      {fields.rule === 'theme' ? (
        <div className="profile-field">
          <span className="profile-label" id={`${ids}-theme`}>
            {t('admin.badges.fields.theme')}
          </span>
          {themes.length === 0 ? (
            <p className="profile-note">{t('admin.quests.noThemes')}</p>
          ) : (
            <div className="chips" role="group" aria-labelledby={`${ids}-theme`}>
              {themes.map((theme) => (
                <button
                  key={theme.id}
                  type="button"
                  className="chip hit"
                  aria-pressed={fields.themeId === theme.id}
                  disabled={fixed}
                  onClick={() => set({ themeId: theme.id })}
                >
                  {theme.name[lang] ?? theme.name.en ?? theme.slug}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}
      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-points`}>
          {t('admin.badges.fields.points')}
        </label>
        <div className="field">
          <input
            id={`${ids}-points`}
            inputMode="numeric"
            disabled={fixed || !mayPay(fields.rule)}
            value={String(fields.points)}
            onChange={(event) => set({ points: Number(event.target.value.replace(/\D/g, '')) })}
          />
        </div>
        <p className="profile-note">
          {t(mayPay(fields.rule) ? 'admin.badges.pointsNote' : 'admin.badges.noPointsNote')}
        </p>
      </div>
      <fieldset className="profile-field">
        <legend className="profile-label">{t('admin.badges.limited')}</legend>
        <p className="profile-note">{t('admin.badges.limitedNote')}</p>
        {(['startsOn', 'endsOn'] as const).map((key) => (
          <div className="profile-field" key={key}>
            <label className="profile-label" htmlFor={`${ids}-${key}`}>
              {t(`admin.badges.fields.${key}`)}
            </label>
            <div className="field">
              <input
                id={`${ids}-${key}`}
                type="date"
                disabled={fixed}
                value={fields[key] ?? ''}
                onChange={(event) => set({ [key]: event.target.value || null })}
              />
            </div>
          </div>
        ))}
      </fieldset>
      {chips(
        'status',
        BADGE_STATUSES,
        fields.status,
        (status) => set({ status }),
        (status) => t(`admin.badges.statuses.${status}`),
        (status) => fixed && status === 'draft',
      )}
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`admin.badges.errors.${error}`)}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online}>
        {t('admin.badges.save')}
      </button>
      {badge?.status === 'draft' ? (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => void remove()}
        >
          {t(confirming ? 'admin.partners.confirmDelete' : 'admin.badges.delete')}
        </button>
      ) : null}
    </form>
  )
}
