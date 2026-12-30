import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../../components/icons/Icon'
import { SwitchRow } from '../../../components/screen/SwitchRow'
import { useToast } from '../../../components/toast/toastContext'
import { TEXT_LANGUAGES } from '../../../lib/api/partners'
import { adminQuests, type Quest } from '../../../lib/api/quests'
import {
  deleteRoute,
  ROUTE_KINDS,
  saveRoute,
  SURFACES,
  type Route,
  type RouteFields,
} from '../../../lib/api/routes'
import { useOnline } from '../../../pwa/useOnline'
import { TestersOnlySwitch } from '../TestersOnlySwitch'
import { SUMMARY_MAX, tidyTexts, TITLE_MAX } from '../quests/questFields'
import { routeError, toggleKind, type RouteFieldError } from './routeFields'

const EMPTY: RouteFields = {
  title: {},
  summary: {},
  kinds: [],
  surface: 'paved',
  learnerFriendly: false,
  questId: null,
  testersOnly: false,
}

const fieldsOf = (route: Route): RouteFields => ({
  title: route.title,
  summary: route.summary,
  kinds: route.kinds,
  surface: route.surface,
  learnerFriendly: route.learnerFriendly,
  questId: route.questId,
  testersOnly: route.testersOnly,
})

/**
 * A library route's details (M12 task 3): its texts in three languages, kinds of road, surface,
 * learner-friendly and the quest that runs on it. The line and cover come next. Nothing about time
 * or speed (RK-150). All of it may change once published.
 */
export function RouteForm({
  route,
  onSaved,
  onDeleted,
}: {
  route: Route | null
  onSaved: (id: string) => void
  onDeleted: () => void
}) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const ids = useId()
  const [fields, setFields] = useState<RouteFields>(route ? fieldsOf(route) : EMPTY)
  const [quests, setQuests] = useState<Quest[]>([])
  const [error, setError] = useState<RouteFieldError | 'questTaken' | 'failed' | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const set = (change: Partial<RouteFields>) => setFields((last) => ({ ...last, ...change }))
  const languageName = new Intl.DisplayNames([i18n.language], { type: 'language' })
  const lang = i18n.language as 'en' | 'lv' | 'ru'

  useEffect(() => {
    let current = true
    void adminQuests().then((result) => current && result.ok && setQuests(result.value))
    return () => {
      current = false
    }
  }, [])

  async function save(event: FormEvent) {
    event.preventDefault()
    const tidy = { ...fields, title: tidyTexts(fields.title), summary: tidyTexts(fields.summary) }
    const wrong = routeError(tidy)
    if (wrong) return setError(wrong)
    setBusy(true)
    setError(null)
    const result = await saveRoute(route?.id ?? null, tidy)
    setBusy(false)
    if (!result.ok) return setError('failed')
    if (result.value === 'questTaken') return setError('questTaken')
    toast(t('admin.routes.saved'))
    onSaved(result.value)
  }

  async function remove() {
    if (!route) return
    if (!confirming) return setConfirming(true)
    setBusy(true)
    const result = await deleteRoute(route.id)
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(t('admin.routes.deleted'))
    onDeleted()
  }

  // Archived quests can't be challenged; the one linked stays listed so it can be seen and changed.
  const questOptions = quests.filter((q) => q.status !== 'archived' || q.id === fields.questId)

  return (
    <form className="profile-form" noValidate onSubmit={(event) => void save(event)}>
      {route ? (
        <p className="profile-note">
          {t(`admin.routes.status.${route.status}`)}
          {route.routeKm !== null
            ? ` · ${t('garage.km', { km: route.routeKm.toLocaleString(i18n.language) })}`
            : ''}
          {route.startTown
            ? ` · ${t(route.startNear ? 'rideOut.card.startsNear' : 'rideOut.card.startsIn', { town: route.startTown })}`
            : ''}
        </p>
      ) : null}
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
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-kinds`}>
          {t('admin.routes.fields.kinds')}
        </span>
        <div className="chips" role="group" aria-labelledby={`${ids}-kinds`}>
          {ROUTE_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              className="chip hit"
              aria-pressed={fields.kinds.includes(kind)}
              onClick={() => set({ kinds: toggleKind(fields.kinds, kind) })}
            >
              {t(`admin.routes.kinds.${kind}`)}
            </button>
          ))}
        </div>
        <p className="profile-note">{t('admin.routes.kindsNote')}</p>
      </div>
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-surface`}>
          {t('admin.routes.fields.surface')}
        </span>
        <div className="chips" role="group" aria-labelledby={`${ids}-surface`}>
          {SURFACES.map((surface) => (
            <button
              key={surface}
              type="button"
              className="chip hit"
              aria-pressed={fields.surface === surface}
              onClick={() => set({ surface })}
            >
              {t(`admin.routes.surfaces.${surface}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="card card--flush">
        <SwitchRow
          label={t('admin.routes.fields.learner')}
          hint={t('admin.routes.learnerHint')}
          checked={fields.learnerFriendly}
          disabled={busy}
          onChange={(learnerFriendly) => set({ learnerFriendly })}
        />
      </div>
      <div className="profile-field">
        <label className="profile-label" htmlFor={`${ids}-quest`}>
          {t('admin.routes.fields.quest')}
        </label>
        <div className="field">
          <select
            id={`${ids}-quest`}
            value={fields.questId ?? ''}
            onChange={(event) => set({ questId: event.target.value || null })}
          >
            <option value="">{t('admin.routes.noQuest')}</option>
            {questOptions.map((quest) => (
              <option key={quest.id} value={quest.id}>
                {`${quest.title[lang] ?? quest.title.en ?? t('admin.quests.untitled')} · ${t(`admin.quests.status.${quest.status}`)}`}
              </option>
            ))}
          </select>
        </div>
        <p className="profile-note">{t('admin.routes.questNote')}</p>
      </div>
      <TestersOnlySwitch
        checked={fields.testersOnly}
        disabled={busy}
        onChange={(testersOnly) => set({ testersOnly })}
      />
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(error === 'questTaken' ? 'admin.routes.questTaken' : `admin.quests.errors.${error}`)}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online}>
        {t('admin.routes.save')}
      </button>
      {route?.status === 'draft' ? (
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
