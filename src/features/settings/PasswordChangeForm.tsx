import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../components/toast/toastContext'
import { resetPassword, sendPasswordResetCode } from '../../lib/api/auth'
import { CodeField, FormMessage, PasswordField } from '../auth/fields'
import { ResendButton } from '../auth/forms'
import { codeError, newPasswordError, type FormErrorKey } from '../auth/validation'

interface PasswordChangeFormProps {
  /** The account's email: the code goes there. */
  email: string
  online: boolean
  /** Signs in only with Google so far: a password adds signing in by email. */
  googleOnly: boolean
  onDone: () => void
}

/**
 * Settings › Account and profile › Password (PROJECT_PLAN.md §8): a code to the account's email,
 * then the new password,
 * as with Forgot password (the same email template). The code proves the email is the rider's,
 * so no current password is asked, and a rider who signs in with Google can set one too.
 */
export function PasswordChangeForm({ email, online, googleOnly, onDone }: PasswordChangeFormProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const [codeSent, setCodeSent] = useState(false)
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<FormErrorKey | null>(null)

  async function send() {
    setBusy(true)
    setError(null)
    const result = await sendPasswordResetCode(email)
    setBusy(false)
    if (result.ok) setCodeSent(true)
    else setError(result.error)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    const invalid = codeError(code) ?? newPasswordError(password)
    if (invalid) {
      setError(invalid)
      return
    }
    setBusy(true)
    setError(null)
    const result = await resetPassword(email, code, password)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    toast(t('settings.password.changed'))
    onDone()
  }

  if (!codeSent) {
    return (
      <div className="form">
        <p className="screen-text">{t('settings.password.intro', { email })}</p>
        {googleOnly ? <p className="screen-note">{t('settings.password.googleNote')}</p> : null}
        <FormMessage error={error} />
        <button
          type="button"
          className="btn btn-primary"
          disabled={!online || busy}
          aria-busy={busy}
          onClick={() => void send()}
        >
          {t('settings.password.send')}
        </button>
        {online ? null : <p className="screen-note">{t('settings.offline')}</p>}
      </div>
    )
  }

  return (
    <form className="form" noValidate onSubmit={(event) => void save(event)}>
      <p className="screen-text">{t('auth.resetCodeIntro', { email })}</p>
      <CodeField value={code} onChange={setCode} />
      <PasswordField value={password} onChange={setPassword} isNew />
      <FormMessage error={error} />
      <button type="submit" className="btn btn-primary" disabled={!online || busy} aria-busy={busy}>
        {t('settings.password.save')}
      </button>
      <ResendButton online={online} resend={() => sendPasswordResetCode(email)} />
      <p className="screen-note">{t('settings.password.noCode')}</p>
    </form>
  )
}
