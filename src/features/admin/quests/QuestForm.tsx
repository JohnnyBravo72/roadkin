import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../../components/icons/Icon'
import { SwitchRow } from '../../../components/screen/SwitchRow'
import { useToast } from '../../../components/toast/toastContext'
import { adminPartners, TEXT_LANGUAGES, type Partner } from '../../../lib/api/partners'
import {
  adminQuestThemes,
  deleteQuest,
  DIFFICULTIES,
  QUEST_KINDS,
  saveQuest,
  type Quest,
  type QuestFields,
  type QuestTheme,
} from '../../../lib/api/quests'
import { useOnline } from '../../../pwa/useOnline'
import { TestersOnlySwitch } from '../TestersOnlySwitch'
import { questError, SUMMARY_MAX, tidyTexts, TITLE_MAX, type QuestFieldError } from './questFields'

const EMPTY: QuestFields = {
  kind: 'thematic',
  themeId: null,
  partnerId: null,
  title: {},
  summary: {},
  difficulty: 'medium',
  beginnerFriendly: false,
  // The owner's defaults for new quests (27 Dec 2026): in order, and 50 m (CheckpointForm).
  inOrder: true,
  points: 100,
  availableFrom: null,
  availableUntil: null,
  testersOnly: false,
}

function fieldsOf(quest: Quest): QuestFields {
  return {
    kind: quest.kind,
    themeId: quest.themeId,
    partnerId: quest.partnerId,
    title: quest.title,
    summary: quest.summary,
    difficulty: quest.difficulty,
    beginnerFriendly: quest.beginnerFriendly,
    inOrder: quest.inOrder,
    points: quest.points,
    availableFrom: quest.availableFrom,
    availableUntil: quest.availableUntil,
    testersOnly: quest.testersOnly,
  }
}

/**
 * A quest's details (M9 task 3, part 3a): thematic or a partner's, its texts in three languages,
 * difficulty, beginner-friendly, points, order rule and when it is available. Route and
 * checkpoints come next. Once published, the kind, theme or partner, points and order stay.
 */
export function QuestForm({
  quest,
  onSaved,
  onDeleted,
}: {
  quest: Quest | null
  onSaved: (id: string) => void
  onDeleted: () => void
}) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const ids = useId()
  const [fields, setFields] = useState<QuestFields>(quest ? fieldsOf(quest) : EMPTY)
  const [themes, setThemes] = useState<QuestTheme[]>([])
  const [partners, setPartners] = useState<Partner[]>([])
  const [error, setError] = useState<QuestFieldError | 'failed' | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const set = (change: Partial<QuestFields>) => setFields((last) => ({ ...last, ...change }))
  const fixed = quest !== null && quest.status !== 'draft'
  const languageName = new Intl.DisplayNames([i18n.language], { type: 'language' })
  const lang = i18n.language as 'en' | 'lv' | 'ru'

  useEffect(() => {
    let current = true
    void adminQuestThemes().then((result) => current && result.ok && setThemes(result.value))
    void adminPartners().then((result) => current && result.ok && setPartners(result.value))
    return () => {
      current = false
    }
  }, [])

  async function save(event: FormEvent) {
    event.preventDefault()
    const tidy = { ...fields, title: tidyTexts(fields.title), summary: tidyTexts(fields.summary) }
    const wrong = questError(tidy)
    if (wrong) return setError(wrong)
    setBusy(true)
    setError(null)
    const result = await saveQuest(quest?.id ?? null, tidy)
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(t('admin.quests.saved'))
    onSaved(result.value)
  }

  async function remove() {
    if (!quest) return
    if (!confirming) return setConfirming(true)
    setBusy(true)
    const result = await deleteQuest(quest.id)
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(t('admin.quests.deleted'))
    onDeleted()
  }

  const chips = <T extends string>(
    label: string,
    values: readonly T[],
    value: T,
    pick: (value: T) => void,
    text: (value: T) => string,
  ) => (
    <div className="profile-field">
      <span className="profile-label" id={`${ids}-${label}`}>
        {t(`admin.quests.fields.${label}` as 'admin.quests.fields.kind')}
      </span>
      <div className="chips" role="group" aria-labelledby={`${ids}-${label}`}>
        {values.map((option) => (
          <button
            key={option}
            type="button"
            className="chip hit"
            aria-pressed={value === option}
            disabled={fixed && label === 'kind'}
            onClick={() => pick(option)}
          >
            {text(option)}
          </button>
        ))}
      </div>
    </div>
  )

  return (
    <form className="profile-form" noValidate onSubmit={(event) => void save(event)}>
      {quest ? (
        <p className="profile-note">
          {t(`admin.quests.status.${quest.status}`)}
          {quest.routeKm !== null ? ` · ${t('garage.km', { km: quest.routeKm })}` : ''}
        </p>
      ) : null}
      {chips(
        'kind',
        QUEST_KINDS,
        fields.kind,
        (kind) => set({ kind }),
        (kind) => t(`admin.quests.kinds.${kind}`),
      )}
      {fields.kind === 'thematic' ? (
        <div className="profile-field">
          <span className="profile-label" id={`${ids}-theme`}>
            {t('admin.quests.fields.theme')}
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
      ) : (
        <div className="profile-field">
          <label className="profile-label" htmlFor={`${ids}-partner`}>
            {t('admin.quests.fields.partner')}
          </label>
          <div className="field">
            <select
              id={`${ids}-partner`}
              value={fields.partnerId ?? ''}
              disabled={fixed}
              onChange={(event) => set({ partnerId: event.target.value || null })}
            >
              <option value="">{t('admin.quests.pickPartner')}</option>
              {partners.map((partner) => (
                <option key={partner.id} value={partner.id}>
                  {partner.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      {TEXT_LANGUAGES.map((code) => (
        <div className="profile-field" key={`title-${code}`}>
          <label className="profile-label" htmlFor={`${ids}-title-${code}`}>
            {t('admin.quests.fields.title', { language: languageName.of(code) })}
          </label>
          <div className="field">
            <input
              id={`${ids}-title-${code}`}
              autoComplete="off"
              maxLength={TITLE_MAX}
              value={fields.title[code] ?? ''}
              onChange={(event) => set({ title: { ...fields.title, [code]: event.target.value } })}
            />
          </div>
        </div>
      ))}
      {TEXT_LANGUAGES.map((code) => (
        <div className="profile-field" key={`summary-${code}`}>
          <label className="profile-label" htmlFor={`${ids}-summary-${code}`}>
            {t('admin.quests.fields.summary', { language: languageName.of(code) })}
          </label>
          <textarea
            id={`${ids}-summary-${code}`}
            className="ride-note"
            maxLength={SUMMARY_MAX}
            value={fields.summary[code] ?? ''}
            onChange={(event) =>
              set({ summary: { ...fields.summary, [code]: event.target.value } })
            }
          />
        </div>
      ))}
      {chips(
        'difficulty',
        DIFFICULTIES,
        fields.difficulty,
        (difficulty) => set({ difficulty }),
        (d) => t(`admin.quests.difficulties.${d}`),
      )}
      <div className="card card--flush">
        <SwitchRow
          label={t('admin.quests.fields.beginner')}
          hint={t('admin.quests.beginnerHint')}
          checked={fields.beginnerFriendly}
          disabled={busy}
          onChange={(beginnerFriendly) => set({ beginnerFriendly })}
        />
        <SwitchRow
          label={t('admin.quests.fields.inOrder')}
          hint={t('admin.quests.inOrderHint')}
          checked={fields.inOrder}
          disabled={busy || fixed}
          onChange={(inOrder) => set({ inOrder })}
        />
      </div>
      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-points`}>
          {t('admin.quests.fields.points')}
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
        <p className="profile-note">{t('admin.quests.pointsNote')}</p>
      </div>
      {(['availableFrom', 'availableUntil'] as const).map((key) => (
        <div className="profile-field" key={key}>
          <label className="profile-label" htmlFor={`${ids}-${key}`}>
            {t(`admin.quests.fields.${key}`)}
          </label>
          <div className="field">
            <input
              id={`${ids}-${key}`}
              type="date"
              value={fields[key] ?? ''}
              onChange={(event) => set({ [key]: event.target.value || null })}
            />
          </div>
        </div>
      ))}
      <TestersOnlySwitch
        checked={fields.testersOnly}
        disabled={busy}
        onChange={(testersOnly) => set({ testersOnly })}
      />
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`admin.quests.errors.${error}`)}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online}>
        {t('admin.quests.save')}
      </button>
      {quest?.status === 'draft' ? (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || !online}
          onClick={() => void remove()}
        >
          {t(confirming ? 'admin.partners.confirmDelete' : 'admin.quests.delete')}
        </button>
      ) : null}
    </form>
  )
}
