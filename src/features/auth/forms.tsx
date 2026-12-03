import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  resendSignUpCode,
  resetPassword,
  sendPasswordResetCode,
  sendSignInCode,
  signInWithGoogle,
  signInWithPassword,
  signUp,
  verifyEmailCode,
  type AuthResult,
} from '../../lib/api/auth'
import { CodeField, EmailField, FormMessage, PasswordField } from './fields'
import { useCooldown } from './useCooldown'
import { codeError, emailError, newPasswordError, type FormErrorKey } from './validation'

/** Busy state and the message to show for one form's request. */
function useAction(initialError: FormErrorKey | null = null) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<FormErrorKey | null>(initialError)
  async function act(task: () => Promise<AuthResult>): Promise<AuthResult> {
    setBusy(true)
    setError(null)
    const result = await task()
    setBusy(false)
    if (!result.ok) setError(result.error)
    return result
  }
  return { busy, error, setError, act }
}

interface EmailProps {
  email: string
  onEmail: (email: string) => void
  online: boolean
}

export function GoogleButton({
  online,
  initialError = null,
}: {
  online: boolean
  /** Google came back without signing in. */
  initialError?: FormErrorKey | null
}) {
  const { t } = useTranslation()
  const { busy, error, act } = useAction(initialError)
  return (
    <>
      <button
        type="button"
        className="btn btn-ghost"
        disabled={!online || busy}
        aria-busy={busy}
        onClick={() => void act(signInWithGoogle)}
      >
        {t('auth.google')}
      </button>
      <FormMessage error={error} />
    </>
  )
}

export function SignInForm({
  email,
  onEmail,
  online,
  onForgot,
  onUseCode,
  onConfirmNeeded,
}: EmailProps & {
  onForgot: () => void
  onUseCode: () => void
  /** The account exists but its email isn't confirmed: a new code went out. */
  onConfirmNeeded: () => void
}) {
  const { t } = useTranslation()
  const [password, setPassword] = useState('')
  const { busy, error, setError, act } = useAction()

  async function submit(event: FormEvent) {
    event.preventDefault()
    const invalid = emailError(email) ?? (password ? null : 'enterPassword')
    if (invalid) {
      setError(invalid)
      return
    }
    const result = await act(() => signInWithPassword(email.trim(), password))
    if (!result.ok && result.error === 'emailNotConfirmed') {
      await resendSignUpCode(email.trim())
      onConfirmNeeded()
    }
  }

  return (
    <form className="form" noValidate onSubmit={(event) => void submit(event)}>
      <EmailField value={email} onChange={onEmail} />
      <PasswordField value={password} onChange={setPassword} />
      <button type="button" className="link-btn" onClick={onForgot}>
        {t('auth.forgot')}
      </button>
      <FormMessage error={error} />
      <button type="submit" className="btn btn-primary" disabled={!online || busy} aria-busy={busy}>
        {t('auth.signIn')}
      </button>
      <button type="button" className="link-btn" onClick={onUseCode}>
        {t('auth.useCode')}
      </button>
    </form>
  )
}

export function SignUpForm({
  email,
  onEmail,
  online,
  onCodeSent,
}: EmailProps & { onCodeSent: () => void }) {
  const { t } = useTranslation()
  const [password, setPassword] = useState('')
  const { busy, error, setError, act } = useAction()

  async function submit(event: FormEvent) {
    event.preventDefault()
    const invalid = emailError(email) ?? newPasswordError(password)
    if (invalid) {
      setError(invalid)
      return
    }
    const result = await act(() => signUp(email.trim(), password))
    if (result.ok) onCodeSent()
  }

  return (
    <form className="form" noValidate onSubmit={(event) => void submit(event)}>
      <EmailField value={email} onChange={onEmail} />
      <PasswordField value={password} onChange={setPassword} isNew />
      <FormMessage error={error} />
      <button type="submit" className="btn btn-primary" disabled={!online || busy} aria-busy={busy}>
        {t('auth.signUpButton')}
      </button>
    </form>
  )
}

/** One email field and "Send code": for passwordless sign-in and for a password reset. */
export function CodeRequestForm({
  email,
  onEmail,
  online,
  intro,
  send,
  onSent,
}: EmailProps & {
  intro: string
  send: (email: string) => Promise<AuthResult>
  onSent: () => void
}) {
  const { t } = useTranslation()
  const { busy, error, setError, act } = useAction()

  async function submit(event: FormEvent) {
    event.preventDefault()
    const invalid = emailError(email)
    if (invalid) {
      setError(invalid)
      return
    }
    const result = await act(() => send(email.trim()))
    if (result.ok) onSent()
  }

  return (
    <form className="form" noValidate onSubmit={(event) => void submit(event)}>
      <p className="signin__intro">{intro}</p>
      <EmailField value={email} onChange={onEmail} />
      <FormMessage error={error} />
      <button type="submit" className="btn btn-primary" disabled={!online || busy} aria-busy={busy}>
        {t('auth.sendCode')}
      </button>
    </form>
  )
}

/** "Send a new code", waiting a minute between emails as Supabase requires. */
function ResendButton({ online, resend }: { online: boolean; resend: () => Promise<AuthResult> }) {
  const { t } = useTranslation()
  const { remaining, start } = useCooldown()
  const { busy, error, act } = useAction()
  const [sent, setSent] = useState(false)

  async function onClick() {
    setSent(false)
    const result = await act(resend)
    if (result.ok) {
      setSent(true)
      start()
    }
  }

  return (
    <>
      <button
        type="button"
        className="link-btn"
        disabled={!online || busy || remaining > 0}
        onClick={() => void onClick()}
      >
        {remaining > 0 ? t('auth.resendIn', { seconds: remaining }) : t('auth.resend')}
      </button>
      <FormMessage error={error} ok={sent ? t('auth.codeSentAgain') : null} />
    </>
  )
}

/**
 * Enter the code from a sign-up or sign-in email. Success signs the rider in.
 *
 * Signing up with an email that already has an account sends no code, while Supabase answers
 * exactly as for a new account (so nobody learns which emails have one). Every sign-up therefore
 * gets the same hint and a way back to signing in.
 */
export function CodeForm({
  email,
  online,
  purpose,
  notice = null,
  onSignIn,
  onOtherEmail,
}: {
  email: string
  online: boolean
  purpose: 'signUp' | 'signIn'
  /** Why we're here, e.g. the email needed confirming first. */
  notice?: FormErrorKey | null
  /** Back to signing in, keeping the email (offered after a sign-up). */
  onSignIn: () => void
  onOtherEmail: () => void
}) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const { busy, error, setError, act } = useAction(notice)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const invalid = codeError(code)
    if (invalid) {
      setError(invalid)
      return
    }
    await act(() => verifyEmailCode(email, code))
  }

  return (
    <form className="form" noValidate onSubmit={(event) => void submit(event)}>
      <p className="signin__intro">{t('auth.codeSent', { email })}</p>
      <CodeField value={code} onChange={setCode} />
      <FormMessage error={error} />
      <button type="submit" className="btn btn-primary" disabled={!online || busy} aria-busy={busy}>
        {t('auth.confirm')}
      </button>
      <ResendButton
        online={online}
        resend={() => (purpose === 'signUp' ? resendSignUpCode(email) : sendSignInCode(email))}
      />
      {purpose === 'signUp' ? (
        <>
          <p className="signin__hint">{t('auth.noCodeSignUp')}</p>
          <button type="button" className="link-btn" onClick={onSignIn}>
            {t('auth.signInInstead')}
          </button>
        </>
      ) : (
        <p className="signin__hint">{t('auth.noCode')}</p>
      )}
      <button type="button" className="link-btn" onClick={onOtherEmail}>
        {t('auth.otherEmail')}
      </button>
    </form>
  )
}

/** The code from the reset email plus a new password; success signs the rider in. */
export function ResetForm({
  email,
  online,
  onDone,
  onOtherEmail,
}: {
  email: string
  online: boolean
  onDone: () => void
  onOtherEmail: () => void
}) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const { busy, error, setError, act } = useAction()

  async function submit(event: FormEvent) {
    event.preventDefault()
    const invalid = codeError(code) ?? newPasswordError(password)
    if (invalid) {
      setError(invalid)
      return
    }
    const result = await act(() => resetPassword(email, code, password))
    if (result.ok) onDone()
  }

  return (
    <form className="form" noValidate onSubmit={(event) => void submit(event)}>
      <p className="signin__intro">{t('auth.resetCodeIntro', { email })}</p>
      <CodeField value={code} onChange={setCode} />
      <PasswordField value={password} onChange={setPassword} isNew />
      <FormMessage error={error} />
      <button type="submit" className="btn btn-primary" disabled={!online || busy} aria-busy={busy}>
        {t('auth.resetButton')}
      </button>
      <ResendButton online={online} resend={() => sendPasswordResetCode(email)} />
      <button type="button" className="link-btn" onClick={onOtherEmail}>
        {t('auth.otherEmail')}
      </button>
    </form>
  )
}
