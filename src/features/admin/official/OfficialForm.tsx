import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../../components/icons/Icon'
import { useToast } from '../../../components/toast/toastContext'
import { adminBadges, type Badge } from '../../../lib/api/badges'
import {
  deleteOfficialChallenge,
  OFFICIAL_GOALS,
  OFFICIAL_STATUSES,
  saveOfficialChallenge,
  type OfficialChallenge,
  type OfficialFields,
} from '../../../lib/api/officialChallenges'
import { adminPartners, TEXT_LANGUAGES, type Partner } from '../../../lib/api/partners'
import { adminQuestThemes, type QuestTheme } from '../../../lib/api/quests'
import { useOnline } from '../../../pwa/useOnline'
import { lockedOnceLive } from '../badges/badgeFields'
import { tidyTexts } from '../quests/questFields'
import {
  OFFICIAL_SUMMARY_MAX,
  OFFICIAL_TITLE_MAX,
  officialError,
  type OfficialFieldError,
} from './officialFields'

const EMPTY: OfficialFields = {
  slug: '',
  title: {},
  summary: {},
  goal: 'quests',
  goalValue: 1,
  themeId: null,
  partnerId: null,
  badgeId: null,
  points: 100,
  startsOn: '',
  endsOn: '',
  status: 'draft',
}

type FormError = OfficialFieldError | 'taken' | 'locked' | 'failed'

/**
 * An official challenge (M11 task 3): its words, its goal and days, its points and badge, and a
 * partner as host. Once published, the goal, days, points and badge are shown, not changed.
 */
export function OfficialForm({
  challenge,
  onDone,
}: {
  challenge: OfficialChallenge | null
  onDone: () => void
}) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const ids = useId()
  const [fields, setFields] = useState<OfficialFields>(challenge ?? EMPTY)
  const [error, setError] = useState<FormError | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [themes, setThemes] = useState<QuestTheme[]>([])
  const [partners, setPartners] = useState<Partner[]>([])
  const [badges, setBadges] = useState<Badge[]>([])
  const languageName = new Intl.DisplayNames([i18n.language], { type: 'language' })
  const lang = i18n.language as 'en' | 'lv' | 'ru'
  const fixed = lockedOnceLive(challenge?.status ?? null)
  const set = (change: Partial<OfficialFields>) =>
    setFields((current) => ({ ...current, ...change }))

  useEffect(() => {
    let current = true
    void Promise.all([adminQuestThemes(), adminPartners(), adminBadges()]).then(
      ([themeList, partnerList, badgeList]) => {
        if (!current) return
        if (themeList.ok) setThemes(themeList.value)
        if (partnerList.ok) setPartners(partnerList.value)
        if (badgeList.ok) setBadges(badgeList.value.filter((badge) => badge.rule === 'challenge'))
      },
    )
    return () => {
      current = false
    }
  }, [])

  async function save(event: FormEvent) {
    event.preventDefault()
    const tidy = {
      ...fields,
      slug: fields.slug.trim(),
      title: tidyTexts(fields.title),
      summary: tidyTexts(fields.summary),
    }
    const wrong = officialError(tidy)
    if (wrong) return setError(wrong)
    setBusy(true)
    setError(null)
    const result = await saveOfficialChallenge(challenge?.id ?? null, tidy)
    setBusy(false)
    if (!result.ok) return setError('failed')
    if (result.value !== 'saved') return setError(result.value)
    toast(t('admin.official.saved'))
    onDone()
  }

  async function remove() {
    if (!challenge) return
    if (!confirming) return setConfirming(true)
    setBusy(true)
    const result = await deleteOfficialChallenge(challenge.id)
    setBusy(false)
    if (!result.ok) return setError('failed')
    if (result.value === 'locked') return setError('locked')
    toast(t('admin.official.deleted'))
    onDone()
  }

  const textFields = (key: 'title' | 'summary', max: number) =>
    TEXT_LANGUAGES.map((code) => (
      <div className="profile-field" key={`${key}-${code}`}>
        <label className="profile-label" htmlFor={`${ids}-${key}-${code}`}>
          {t(`admin.official.fields.${key}`, { language: languageName.of(code) })}
        </label>
        {key === 'title' ? (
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
      <p className="profile-note">{t('admin.official.ethos')}</p>
      {fixed ? <p className="profile-note">{t('admin.official.lockedNote')}</p> : null}
      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-slug`}>
          {t('admin.official.fields.slug')}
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
      </div>
      {textFields('title', OFFICIAL_TITLE_MAX)}
      {textFields('summary', OFFICIAL_SUMMARY_MAX)}
      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-goal`}>
          {t('admin.official.fields.goal')}
        </label>
        <div className="field">
          <select
            id={`${ids}-goal`}
            value={fields.goal}
            disabled={fixed}
            onChange={(event) => set({ goal: event.target.value as OfficialFields['goal'] })}
          >
            {OFFICIAL_GOALS.map((goal) => (
              <option key={goal} value={goal}>
                {t(`admin.official.goals.${goal}`)}
              </option>
            ))}
          </select>
        </div>
        {fields.goal === 'km' ? <p className="profile-note">{t('admin.badges.kmNote')}</p> : null}
      </div>
      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-value`}>
          {t(fields.goal === 'km' ? 'admin.badges.fields.km' : 'admin.badges.fields.threshold')}
        </label>
        <div className="field">
          <input
            id={`${ids}-value`}
            inputMode="numeric"
            disabled={fixed}
            value={String(fields.goalValue)}
            onChange={(event) => set({ goalValue: Number(event.target.value.replace(/\D/g, '')) })}
          />
        </div>
      </div>
      {fields.goal === 'quests_in_theme' ? (
        <div className="profile-field">
          <span className="profile-label" id={`${ids}-theme`}>
            {t('admin.badges.fields.theme')}
          </span>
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
        </div>
      ) : null}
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
              value={fields[key]}
              onChange={(event) => set({ [key]: event.target.value })}
            />
          </div>
        </div>
      ))}
      <p className="profile-note">{t('admin.official.daysNote')}</p>
      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-points`}>
          {t('admin.badges.fields.points')}
        </label>
        <div className="field">
          <input
            id={`${ids}-points`}
            inputMode="numeric"
            disabled={fixed}
            value={String(fields.points)}
            onChange={(event) => set({ points: Number(event.target.value.replace(/\D/g, '')) })}
          />
        </div>
        <p className="profile-note">{t('admin.official.pointsNote')}</p>
      </div>
      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-badge`}>
          {t('admin.official.fields.badge')}
        </label>
        <div className="field">
          <select
            id={`${ids}-badge`}
            value={fields.badgeId ?? ''}
            disabled={fixed}
            onChange={(event) => set({ badgeId: event.target.value || null })}
          >
            <option value="">{t('admin.official.noBadge')}</option>
            {badges.map((badge) => (
              <option key={badge.id} value={badge.id}>
                {badge.name[lang] ?? badge.name.en}
              </option>
            ))}
          </select>
        </div>
        <p className="profile-note">{t('admin.official.badgeNote')}</p>
      </div>
      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-host`}>
          {t('admin.official.fields.host')}
        </label>
        <div className="field">
          <select
            id={`${ids}-host`}
            value={fields.partnerId ?? ''}
            onChange={(event) => set({ partnerId: event.target.value || null })}
          >
            <option value="">{t('admin.official.noHost')}</option>
            {partners.map((partner) => (
              <option key={partner.id} value={partner.id}>
                {partner.name}
              </option>
            ))}
          </select>
        </div>
        <p className="profile-note">{t('admin.official.hostNote')}</p>
      </div>
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-status`}>
          {t('admin.badges.fields.status')}
        </span>
        <div className="chips" role="group" aria-labelledby={`${ids}-status`}>
          {OFFICIAL_STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              className="chip hit"
              aria-pressed={fields.status === status}
              disabled={fixed && status === 'draft'}
              onClick={() => set({ status })}
            >
              {t(`admin.badges.statuses.${status}`)}
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`admin.official.errors.${error}`)}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online}>
        {t('admin.official.save')}
      </button>
      {challenge?.status === 'draft' ? (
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
