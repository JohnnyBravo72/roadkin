import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import {
  secondFactor,
  sendSecondFactor,
  startSecondFactor,
  type CodeAnswer,
  type NewFactor,
  type SecondFactor,
} from '../../lib/api/staff'
import { useOnline } from '../../pwa/useOnline'
import { RiderQr } from '../kin/RiderQr'
import '../../screens/ProfileScreen.css'

/**
 * Asks staff for the code from their authenticator app, or helps them set one up, before it shows
 * the admin area (D24), and again once the code is 12 hours old (D80), also on a screen left open.
 * A convenience: without the code the database answers nothing anyway.
 */
export function SecondFactorGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<SecondFactor | { status: 'loading' } | { status: 'error' }>({
    status: 'loading',
  })
  // A code was just typed: the session should count from now.
  const [typed, setTyped] = useState(false)
  const check = () => setAttempt((n) => n + 1)
  const typedNow = () => {
    setTyped(true)
    setState({ status: 'loading' })
    check()
  }

  useEffect(() => {
    let current = true
    void secondFactor().then((result) => {
      if (current) setState(result.ok ? result.value : { status: 'error' })
    })
    return () => {
      current = false
    }
  }, [attempt])

  // When the code runs out, the area closes and asks for it again.
  const until = state.status === 'done' ? state.until : null
  useEffect(() => {
    if (until === null) return
    const timer = window.setTimeout(() => setAttempt((n) => n + 1), Math.max(0, until - Date.now()))
    return () => window.clearTimeout(timer)
  }, [until])

  switch (state.status) {
    case 'done':
      return children
    case 'code':
      return (
        <>
          <p className="screen-text">{t(state.again ? 'admin.mfa.again' : 'admin.mfa.enter')}</p>
          {typed && state.again ? (
            <p className="form-msg" role="alert">
              <Icon name="alert" />
              {t('admin.mfa.notRenewed')}
            </p>
          ) : null}
          <CodeForm factorId={state.factorId} onDone={typedNow} />
          <p className="screen-note">{t('admin.mfa.lost')}</p>
        </>
      )
    case 'setUp':
      return <SetUp onDone={typedNow} />
    case 'error':
      return (
        <>
          <p className="form-msg" role="alert">
            <Icon name="alert" />
            {t('admin.failed')}
          </p>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setState({ status: 'loading' })
              check()
            }}
          >
            {t('admin.retry')}
          </button>
        </>
      )
    default:
      return (
        <p className="screen-note" aria-busy="true">
          {t('admin.loading')}
        </p>
      )
  }
}

/** First time: the QR (or the key, typed) into an authenticator app, then its first code. */
function SetUp({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const online = useOnline()
  const [factor, setFactor] = useState<NewFactor | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function start() {
    setBusy(true)
    setFailed(false)
    const result = await startSecondFactor()
    setBusy(false)
    if (result.ok) setFactor(result.value)
    else setFailed(true)
  }

  if (!factor) {
    return (
      <>
        <p className="screen-text">{t('admin.mfa.why')}</p>
        <p className="screen-note">{t('admin.mfa.devices')}</p>
        {failed ? (
          <p className="form-msg" role="alert">
            <Icon name="alert" />
            {t('admin.failed')}
          </p>
        ) : null}
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !online}
          aria-busy={busy}
          onClick={() => void start()}
        >
          {t('admin.mfa.start')}
        </button>
      </>
    )
  }
  return (
    <>
      <p className="screen-text">{t('admin.mfa.scan')}</p>
      <div className="admin-qr">
        <RiderQr text={factor.uri} label={t('admin.mfa.qr')} />
      </div>
      <p className="screen-note">
        {t('admin.mfa.key')} <code className="admin-key">{factor.secret}</code>
      </p>
      <p className="screen-text">{t('admin.mfa.first')}</p>
      <CodeForm factorId={factor.factorId} onDone={onDone} />
    </>
  )
}

function CodeForm({ factorId, onDone }: { factorId: string; onDone: () => void }) {
  const { t } = useTranslation()
  const online = useOnline()
  const id = useId()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Exclude<CodeAnswer, 'ok'> | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (code.length !== 6) return setError('wrong')
    setBusy(true)
    setError(null)
    const answer = await sendSecondFactor(factorId, code)
    setBusy(false)
    if (answer === 'ok') return onDone()
    setCode('')
    setError(answer)
  }

  return (
    <form className="form" noValidate onSubmit={(event) => void submit(event)}>
      <div>
        <label className="profile-label" htmlFor={id}>
          {t('admin.mfa.code')}
        </label>
        <div className="field">
          <input
            id={id}
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
          />
        </div>
      </div>
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`admin.mfa.errors.${error}`)}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary" disabled={busy || !online} aria-busy={busy}>
        {t('admin.mfa.send')}
      </button>
    </form>
  )
}
