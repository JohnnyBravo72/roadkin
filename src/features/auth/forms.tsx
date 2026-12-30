import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../components/toast/toastContext'
import {
  resendSignUpCode,
  resetPassword,
  sendPasswordResetCode,
  sendSignInCode,
  signInWithGoogle,
  signInWithPassword,
  signUp,
  verifyEmailCode,
  verifySignUpCode,
  type AuthResult,
  type CodeResult,
} from '../../lib/api/auth'
import { NAME_MAX_LENGTH, textValue } from '../profile/profileFields'
import { CodeField, EmailField, FormMessage, NameField, PasswordField } from './fields'
import { RESEND_SECONDS, useCooldown } from './useCooldown'
import { codeError, emailError, nameError, newPasswordError, type FormErrorKey } from './validation'

/** Busy state and the message to show for one form's request. */
function useAction(initialError: FormErrorKey | null = null) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<FormErrorKey | null>(initialError)
  async function act<R extends AuthResult>(task: () => Promise<R>): Promise<R> {
    setBusy(true)
    setError(null)
    const result = await task()
    setBusy(false)
    const outcome: AuthResult = result
    if (!outcome.ok) setError(outcome.error)
    return result
  }
  return { busy, error, setError, act }
}

/** A sign-up code is on its way: what the code step needs to know. */
export interface CodeSent {
  /** Seconds before another code: Supabase's wait when this address had one moments ago. */
  waitSeconds?: number
  /**
   * The password to save once the code is confirmed, after a repeated sign-up (Supabase kept the
   * first one), else null. Kept only in memory.
   */
  password: string | null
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
  /** The account exists but its email isn't confirmed: a new code went out (or did moments ago). */
  onConfirmNeeded: (waitSeconds?: number) => void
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
      const sent = await resendSignUpCode(email.trim())
      onConfirmNeeded(sent.ok ? sent.waitSeconds : undefined)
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
      {/* Quiet: the screen's one main button is Create an account. */}
      <button type="submit" className="btn btn-ghost" disabled={!online || busy} aria-busy={busy}>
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
}: EmailProps & { onCodeSent: (sent: CodeSent) => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const { busy, error, setError, act } = useAction()

  async function submit(event: FormEvent) {
    event.preventDefault()
    const invalid = nameError(name) ?? emailError(email) ?? newPasswordError(password)
    if (invalid) {
      setError(invalid)
      return
    }
    const result = await act(() =>
      signUp(email.trim(), password, textValue(name, NAME_MAX_LENGTH) ?? ''),
    )
    if (result.ok) {
      onCodeSent({
        waitSeconds: result.waitSeconds,
        password: result.passwordMayDiffer ? password : null,
      })
    }
  }

  return (
    <form className="form" noValidate onSubmit={(event) => void submit(event)}>
      <NameField value={name} onChange={setName} />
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
export function ResendButton({
  online,
  resend,
  firstWait = RESEND_SECONDS,
}: {
  online: boolean
  resend: () => Promise<CodeResult>
  /** Seconds before the first new code may be asked for (one was just sent). */
  firstWait?: number
}) {
  const { t } = useTranslation()
  const { remaining, start } = useCooldown(RESEND_SECONDS, firstWait)
  const { busy, error, act } = useAction()
  const [sent, setSent] = useState(false)

  async function onClick() {
    setSent(false)
    const result = await act(resend)
    if (result.ok) {
      // Told to wait instead: the last code, sent moments ago, still works.
      setSent(result.waitSeconds === undefined)
      start(result.waitSeconds)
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
 * gets the same step, the same hint and a way back to signing in. Signing up again with an
 * address never confirmed brings a new code (ARCHITECTURE.md §6), so that rider can finish here.
 */
export function CodeForm({
  email,
  online,
  purpose,
  notice = null,
  waitSeconds = RESEND_SECONDS,
  newPassword = null,
  onSignIn,
  onOtherEmail,
}: {
  email: string
  online: boolean
  purpose: 'signUp' | 'signIn'
  /** Why we're here, e.g. the email needed confirming first. */
  notice?: FormErrorKey | null
  /** Seconds before a new code may be asked for. */
  waitSeconds?: number
  /** After a repeated sign-up: the password to save once the code is confirmed. */
  newPassword?: string | null
  /** Back to signing in, keeping the email (offered after a sign-up). */
  onSignIn: () => void
  onOtherEmail: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const [code, setCode] = useState('')
  const { busy, error, setError, act } = useAction(notice)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const invalid = codeError(code)
    if (invalid) {
      setError(invalid)
      return
    }
    if (purpose === 'signIn') {
      await act(() => verifyEmailCode(email, code))
      return
    }
    const result = await act(() => verifySignUpCode(email, code, newPassword))
    // Signed in all the same (the screen moves on to Home), so say so where it lands.
    if (result.ok && result.passwordNotSaved) toast(t('auth.passwordNotSaved'), { icon: 'alert' })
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
        firstWait={waitSeconds}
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
      {/* The same for every address: nobody learns from this step whether an account exists. */}
      <p className="signin__hint">{t('auth.noCodeReset')}</p>
      <button type="button" className="link-btn" onClick={onOtherEmail}>
        {t('auth.otherEmail')}
      </button>
    </form>
  )
}
