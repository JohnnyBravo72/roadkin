import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { useGoBack } from '../app/useGoBack'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { SwitchRow } from '../components/screen/SwitchRow'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import {
  DAY_KM_MAX,
  draftOf,
  goalsOf,
  WEEK_KM_MAX,
  type GoalError,
} from '../features/progress/goalFields'
import { dayKey } from '../features/progress/rings'
import { Failed } from '../features/progress/Steps'
import { myGoals, saveGoals, type Goals } from '../lib/api/goals'
import { useOnline } from '../pwa/useOnline'
import '../features/progress/Progress.css'
import './ProfileScreen.css'

/** Progress › Edit goals (RK-227, RK-245; D47): km and ride days a week, a daily one only if turned
 * on, and the off-season pause. */
export function GoalsScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()
  const [goals, setGoals] = useState<Goals | 'failed' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const signedIn = status === 'signedIn'
  useEffect(() => {
    if (!signedIn) return
    let current = true
    void myGoals().then((result) => {
      if (current) setGoals(result.ok ? result.value : 'failed')
    })
    return () => {
      current = false
    }
  }, [signedIn, attempt])

  return (
    <SubScreen
      title={t('goals.form.title')}
      eyebrow={t('screens.progress.title')}
      intro={t('goals.form.intro')}
      fallback={paths.progress}
    >
      {status === 'signedOut' ? (
        <SignInFirst text={t('rides.signIn')} />
      ) : goals === 'failed' ? (
        <Failed onRetry={() => setAttempt((n) => n + 1)} />
      ) : goals ? (
        <Form goals={goals} />
      ) : (
        <p className="screen-note" aria-busy="true">
          {t('rides.loading')}
        </p>
      )}
    </SubScreen>
  )
}

function Form({ goals }: { goals: Goals }) {
  const { t, i18n } = useTranslation()
  const ids = useId()
  const toast = useToast()
  const online = useOnline()
  const goBack = useGoBack(paths.progress)
  const [draft, setDraft] = useState(() => draftOf(goals))
  const [error, setError] = useState<GoalError | null>(null)
  const [busy, setBusy] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const today = dayKey(new Date())
  const change = (next: Partial<typeof draft>) => {
    setDraft({ ...draft, ...next })
    setError(null)
  }

  async function save(event: SyntheticEvent) {
    event.preventDefault()
    const next = goalsOf(draft, today)
    if (typeof next === 'string') {
      setError(next)
      form.current?.querySelector<HTMLInputElement>(`[name="${next}"]`)?.focus()
      return
    }
    setBusy(true)
    const result = await saveGoals(next)
    setBusy(false)
    if (!result.ok) return toast(t('rides.failed'), { icon: 'alert' })
    toast(t('goals.form.saved'))
    goBack()
  }

  const kmField = (name: 'weekKm' | 'dayKm', label: string) => (
    <div className="profile-field">
      <label className="profile-label" htmlFor={`${ids}-${name}`}>
        {label}
      </label>
      <div className="field">
        <input
          id={`${ids}-${name}`}
          name={name}
          autoComplete="off"
          inputMode="numeric"
          maxLength={5}
          aria-invalid={error === name || undefined}
          value={draft[name]}
          onChange={(event) => change({ [name]: event.target.value })}
        />
        <span className="field__unit" aria-hidden="true">
          {t('garage.kmUnit')}
        </span>
      </div>
    </div>
  )

  return (
    <form ref={form} className="profile-form" noValidate onSubmit={(event) => void save(event)}>
      {kmField('weekKm', t('goals.form.weekKm'))}
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-days`}>
          {t('goals.form.weekDays')}
        </span>
        <div className="chips chips--days" role="group" aria-labelledby={`${ids}-days`}>
          {[null, 1, 2, 3, 4, 5, 6, 7].map((days) => (
            <button
              key={days}
              type="button"
              className="chip hit"
              aria-pressed={draft.weekDays === days}
              onClick={() => change({ weekDays: days })}
            >
              {days ?? t('goals.form.noDays')}
            </button>
          ))}
        </div>
      </div>
      <div className="card card--flush">
        <SwitchRow
          label={t('goals.form.daily')}
          hint={t('goals.form.dailyHint')}
          checked={draft.daily}
          disabled={busy}
          onChange={(daily) => change({ daily })}
        />
      </div>
      {draft.daily ? kmField('dayKm', t('goals.form.dayKm')) : null}
      <div className="card card--flush">
        <SwitchRow
          label={t('goals.form.pause')}
          hint={t('goals.form.pauseHint')}
          checked={draft.paused}
          disabled={busy}
          onChange={(paused) => change({ paused })}
        />
      </div>
      {draft.paused ? (
        <div className="profile-field">
          <label className="profile-label" htmlFor={`${ids}-until`}>
            {t('goals.form.until')}
          </label>
          <div className="field">
            <input
              id={`${ids}-until`}
              name="until"
              type="date"
              min={today}
              aria-invalid={error === 'until' || undefined}
              value={draft.pausedUntil}
              onChange={(event) => change({ pausedUntil: event.target.value })}
            />
          </div>
          <p className="profile-note">{t('goals.form.untilNote')}</p>
        </div>
      ) : null}
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {error === 'until'
            ? t('goals.form.untilWrong')
            : t('goals.form.kmWrong', {
                max: (error === 'weekKm' ? WEEK_KM_MAX : DAY_KM_MAX).toLocaleString(i18n.language),
              })}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online}>
        {t('goals.form.save')}
      </button>
      {!online ? <p className="profile-note">{t('settings.offline')}</p> : null}
    </form>
  )
}
