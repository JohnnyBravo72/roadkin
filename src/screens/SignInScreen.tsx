import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { paths } from '../app/paths'
import { BrandRow } from '../components/BrandRow'
import { Icon } from '../components/icons/Icon'
import { useSheet } from '../components/sheet/sheetContext'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { GOOGLE_RETURN_PARAM } from '../features/auth/authRedirect'
import { LoginBackground } from '../features/auth/LoginBackground'
import type { FormErrorKey } from '../features/auth/validation'
import {
  CodeForm,
  CodeRequestForm,
  GoogleButton,
  ResetForm,
  SignInForm,
  SignUpForm,
} from '../features/auth/forms'
import { setGuest } from '../features/auth/guest'
import { sendPasswordResetCode, sendSignInCode } from '../lib/api/auth'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useOnline } from '../pwa/useOnline'
import './KinScreen.css'
import './SignInScreen.css'

type Step =
  | { kind: 'signIn' }
  | { kind: 'signUp' }
  | { kind: 'codeRequest' }
  | {
      kind: 'code'
      purpose: 'signUp' | 'signIn'
      notice?: FormErrorKey
      /** Supabase's wait before another code (one went out moments ago). */
      waitSeconds?: number
      /** A repeated sign-up's password, saved once the code is confirmed (memory only). */
      newPassword?: string | null
    }
  | { kind: 'resetRequest' }
  | { kind: 'reset' }

/**
 * Sign in (prototype #login): Google, email and password, an emailed sign-in code, a new
 * account, a password reset, or "Continue as guest". Every email brings a code typed in here,
 * so it all works in an installed iPhone app too. A short ride clip plays behind it.
 */
export function SignInScreen() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { search } = useLocation()
  const { status } = useAuth()
  const online = useOnline()
  const toast = useToast()
  const sheet = useSheet()
  const [step, setStep] = useState<Step>({ kind: 'signIn' })
  const [email, setEmail] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  useDocumentTitle(t('screens.signIn.title'))

  // A new step replaces the form: keyboard and screen-reader users continue from its heading.
  // (Compared with the step on screen, so arriving on Sign in moves no focus, even when React
  // runs the effect twice in development.)
  const shownStep = useRef(step.kind)
  useEffect(() => {
    if (shownStep.current === step.kind) return
    shownStep.current = step.kind
    heading.current?.focus()
  }, [step.kind])

  // Signed in by any route (password, code or Google): on to Home. A reset finishes itself
  // once the new password is saved.
  if (status === 'signedIn' && step.kind !== 'reset') {
    return <Navigate to={paths.home} replace />
  }

  // Back from Google: with ?code=… (supabase-js turns it into a session) or with the marker for
  // a failed return (src/features/auth/authRedirect.ts). Until the session is read, show nothing
  // rather than a form that may go away at once.
  const params = new URLSearchParams(search)
  const backFromGoogle = params.has('code') || params.has(GOOGLE_RETURN_PARAM)
  if (status === 'loading' && backFromGoogle) return null

  // Still signed out after that: explain it under the Google button.
  const googleError: FormErrorKey | null = !backFromGoogle
    ? null
    : params.get(GOOGLE_RETURN_PARAM) === 'expired'
      ? 'googleExpired'
      : 'google'
  const toSignIn = () => setStep({ kind: 'signIn' })

  /** Guests too are 16 or older (D77): asked on this device, before they look around. */
  function continueAsGuest() {
    sheet.open(
      <GuestAge
        onYes={() => {
          setGuest(true)
          void navigate(paths.home, { replace: true })
        }}
      />,
      { label: t('auth.guestAgeTitle') },
    )
  }

  function passwordChanged() {
    toast(t('auth.passwordChanged'))
    void navigate(paths.home, { replace: true })
  }

  const stepTitle = {
    signIn: '',
    signUp: t('auth.signUpTitle'),
    codeRequest: t('auth.codeRequestTitle'),
    code: t('auth.codeTitle'),
    resetRequest: t('auth.resetTitle'),
    reset: t('auth.resetTitle'),
  }[step.kind]

  return (
    <div className="wrap signin">
      <LoginBackground />
      <BrandRow />

      {step.kind === 'signIn' ? (
        <div className="signin__hero">
          <span className="eyebrow signin__eyebrow">{t('screens.signIn.eyebrow')}</span>
          <h1 ref={heading} tabIndex={-1} className="h-xl">
            {t('screens.signIn.heroLine1')}
            <br />
            {t('screens.signIn.heroLine2')} <em>{t('screens.signIn.heroAccent')}</em>
          </h1>
          <p className="signin__body">{t('screens.signIn.body')}</p>
        </div>
      ) : (
        <div className="signin__step">
          <button type="button" className="link-btn signin__back" onClick={toSignIn}>
            <Icon name="back" />
            {t('auth.back')}
          </button>
          <h1 ref={heading} tabIndex={-1} className="h-l">
            {stepTitle}
          </h1>
        </div>
      )}

      {online ? null : (
        <p className="form-msg signin__offline" role="status">
          <Icon name="alert" />
          {t('auth.offline')}
        </p>
      )}

      <div className="signin__forms">
        {step.kind === 'signIn' && (
          <>
            <GoogleButton online={online} initialError={googleError} />
            <p className="or">{t('auth.or')}</p>
            <SignInForm
              email={email}
              onEmail={setEmail}
              online={online}
              onForgot={() => setStep({ kind: 'resetRequest' })}
              onUseCode={() => setStep({ kind: 'codeRequest' })}
              onConfirmNeeded={(waitSeconds) =>
                setStep({
                  kind: 'code',
                  purpose: 'signUp',
                  notice: 'emailNotConfirmed',
                  waitSeconds,
                })
              }
            />
            <p className="signin__switch">
              {t('auth.newRider')}{' '}
              <button
                type="button"
                className="link-btn"
                onClick={() => setStep({ kind: 'signUp' })}
              >
                {t('auth.createAccount')}
              </button>
            </p>
          </>
        )}

        {step.kind === 'signUp' && (
          <>
            <SignUpForm
              email={email}
              onEmail={setEmail}
              online={online}
              onCodeSent={({ waitSeconds, password }) =>
                setStep({ kind: 'code', purpose: 'signUp', waitSeconds, newPassword: password })
              }
            />
            <p className="signin__switch">
              {t('auth.haveAccount')}{' '}
              <button type="button" className="link-btn" onClick={toSignIn}>
                {t('auth.signInLink')}
              </button>
            </p>
          </>
        )}

        {step.kind === 'codeRequest' && (
          <CodeRequestForm
            email={email}
            onEmail={setEmail}
            online={online}
            intro={t('auth.codeRequestIntro')}
            send={sendSignInCode}
            onSent={() => setStep({ kind: 'code', purpose: 'signIn' })}
          />
        )}

        {step.kind === 'code' && (
          <CodeForm
            email={email.trim()}
            online={online}
            purpose={step.purpose}
            notice={step.notice}
            waitSeconds={step.waitSeconds}
            newPassword={step.newPassword}
            onSignIn={toSignIn}
            onOtherEmail={() =>
              setStep(step.purpose === 'signUp' ? { kind: 'signUp' } : { kind: 'codeRequest' })
            }
          />
        )}

        {step.kind === 'resetRequest' && (
          <CodeRequestForm
            email={email}
            onEmail={setEmail}
            online={online}
            intro={t('auth.resetIntro')}
            send={sendPasswordResetCode}
            onSent={() => setStep({ kind: 'reset' })}
          />
        )}

        {step.kind === 'reset' && (
          <ResetForm
            email={email.trim()}
            online={online}
            onDone={passwordChanged}
            onOtherEmail={() => setStep({ kind: 'resetRequest' })}
          />
        )}
      </div>

      {(step.kind === 'signIn' || step.kind === 'signUp') && (
        <div className="signin__guest">
          <button type="button" className="btn btn-ghost" onClick={continueAsGuest}>
            <Icon name="moto" />
            {t('auth.guest')}
          </button>
          <p className="signin__fine">{t('auth.guestNote')}</p>
        </div>
      )}

      {/* No SOS pill before the rider is in the app: 112 stays one tap away on every step. */}
      <p className="signin__emergency">
        <a className="hit" href="tel:112">
          {t('auth.emergency')}
        </a>
      </p>
    </div>
  )
}

/**
 * "Continue as guest" asks first (D77). Younger: told so, and nothing happens. Yes leaves for Home
 * with `replace`, so Home takes the sheet's place in history (sheetContext.ts).
 */
function GuestAge({ onYes }: { onYes: () => void }) {
  const { t } = useTranslation()
  const [young, setYoung] = useState(false)
  return (
    <div className="wrap kin-sheet">
      <h2 className="h-m">{t('auth.guestAgeTitle')}</h2>
      <p className="kin-note">{t('auth.guestAgeText')}</p>
      {young ? (
        <p className="form-msg" role="status">
          {t('auth.guestAgeYoung')}
        </p>
      ) : null}
      <button type="button" className="btn btn-primary" onClick={onYes}>
        {t('auth.guestAgeYes')}
      </button>
      <button type="button" className="btn btn-ghost" onClick={() => setYoung(true)}>
        {t('auth.guestAgeNo')}
      </button>
    </div>
  )
}
