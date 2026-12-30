import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { deleteMyAccount } from '../../lib/api/account'
import { signOut } from '../../lib/api/auth'
import {
  answerFindMe,
  confirmAge,
  saveDisplayName,
  setHandle,
  type HandleErrorKey,
  type MyProfile,
  type ProfileErrorKey,
} from '../../lib/api/profile'
import { useOnline } from '../../pwa/useOnline'
import { FormMessage } from '../auth/fields'
import { profileChanged } from '../profile/profileChanged'
import { ProfileMessage } from '../profile/ProfileMessage'
import {
  HANDLE_MAX_LENGTH,
  handleValue,
  NAME_MAX_LENGTH,
  textValue,
  isHandleFormat,
  typedHandle,
} from '../profile/profileFields'
// The heading and the @handle field look as on the other screens and in Edit profile.
import '../../components/screen/Screen.css'
import '../../screens/ProfileScreen.css'
import { nameAsked, rememberNameAsked } from './nameAsked'
import './AskOnce.css'

type Step = 'age' | 'young' | 'name' | 'handle' | 'find'

interface AskOnceProps {
  profile: MyProfile
  /** The card is done: answered, or closed (which counts as "only by my @handle or QR"). */
  onDone: () => void
}

/**
 * Ask once (RK-164, D13): after the first sign-in, and once for every rider who was never
 * asked, "Pick your @handle" (only while the handle is the generated one), then "Can riders find
 * you by name?" with two equal buttons and nothing pre-selected. A rider without a name is asked
 * for it first, also one who answered the rest long ago (30 Dec 2026). Closing keeps what the rider
 * has. It covers the screen and the tab bar; the SOS pill stays above it.
 */
export function AskOnce({ profile, onDone }: AskOnceProps) {
  const { t } = useTranslation()
  const online = useOnline()
  const ids = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const handleInput = useRef<HTMLInputElement>(null)
  // Which steps this card has is settled when it opens.
  const [steps] = useState<Step[]>(() => [
    ...(profile.ageConfirmedAt === null ? (['age'] as const) : []),
    ...(profile.displayName === null && !nameAsked(profile.id) ? (['name'] as const) : []),
    ...(profile.findMeAskedAt === null
      ? profile.handleChangedAt === null
        ? (['handle', 'find'] as const)
        : (['find'] as const)
      : []),
  ])
  const [step, setStep] = useState<Step>(steps[0])
  const [name, setName] = useState('')
  const [nameMissing, setNameMissing] = useState(false)
  const [handle, setHandleText] = useState(profile.handle)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<HandleErrorKey | ProfileErrorKey | null>(null)
  const [deleteArmed, setDeleteArmed] = useState(false)
  // 16 or older comes first and can't be closed: RoadKin isn't for anyone younger (D77).
  const closable = step !== 'age' && step !== 'young'

  function next() {
    const after = steps[steps.indexOf(step) + 1]
    if (after) setStep(after)
    else onDone()
  }

  async function sayAge() {
    setBusy(true)
    setError(null)
    const result = await confirmAge()
    setBusy(false)
    if (!result.ok) return setError(result.error)
    next()
  }

  async function deleteAll() {
    if (!deleteArmed) return setDeleteArmed(true)
    setBusy(true)
    const result = await deleteMyAccount()
    setBusy(false)
    if (!result.ok) setError(result.error === 'network' ? 'network' : 'unknown')
  }

  // Each step starts with its heading in focus, so a screen reader reads the question.
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
  }, [step])

  function close() {
    if (steps.includes('name')) rememberNameAsked(profile.id)
    // Closing means "only by my @handle or QR". If it can't be saved now, the question simply
    // comes again next time: nothing to tell the rider.
    if (steps.includes('find')) void answerFindMe(false)
    onDone()
  }

  async function saveName(event: FormEvent) {
    event.preventDefault()
    const wanted = textValue(name, NAME_MAX_LENGTH)
    setNameMissing(!wanted)
    if (!wanted) return
    setBusy(true)
    setError(null)
    const result = await saveDisplayName(profile.id, wanted)
    setBusy(false)
    if (!result.ok) return setError(result.error)
    // Home under the card greets the rider by it at once.
    profileChanged()
    next()
  }

  async function saveHandle(event: FormEvent) {
    event.preventDefault()
    const wanted = handleValue(handle)
    if (!isHandleFormat(wanted)) {
      setError('handleFormat')
      handleInput.current?.focus()
      return
    }
    setError(null)
    // Keeping the generated one is a choice too: nothing to save.
    if (wanted !== profile.handle) {
      setBusy(true)
      const picked = await setHandle(wanted)
      setBusy(false)
      if (!picked.ok) {
        setError(picked.error)
        if (picked.error.startsWith('handle')) handleInput.current?.focus()
        return
      }
      setHandleText(picked.value)
    }
    next()
  }

  async function answer(findMe: boolean) {
    setBusy(true)
    setError(null)
    const result = await answerFindMe(findMe)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onDone()
  }

  const titleId = `${ids}-title`
  const stepNumber = steps.indexOf(step) + 1
  const handleError = error !== null && error.startsWith('handle')

  return (
    <div
      className="ask-once"
      role="dialog"
      aria-labelledby={titleId}
      // On the card only: Escape in the SOS sheet over it closes the sheet, not the card.
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !busy && closable) close()
      }}
    >
      <div className="wrap inner">
        <div className="first-row backbar">
          {closable ? (
            <button
              type="button"
              className="iconbtn"
              aria-label={t('kin.askOnce.close')}
              onClick={close}
              disabled={busy}
            >
              <Icon name="x" />
            </button>
          ) : null}
        </div>

        <header className="sub-head">
          <span className="eyebrow">
            {steps.length > 1
              ? t('kin.askOnce.step', { step: stepNumber, total: steps.length })
              : t('kin.askOnce.label')}
          </span>
          <h2 className="h-l" id={titleId} ref={headingRef} tabIndex={-1}>
            {t(`kin.askOnce.${step}Title`)}
          </h2>
          <p className="sub-head__intro">{t(`kin.askOnce.${step}Text`)}</p>
        </header>

        {step === 'age' ? (
          <div className="ask-once__body">
            <div className="ask-once__answers">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !online}
                onClick={() => void sayAge()}
              >
                {t('kin.askOnce.ageYes')}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => setStep('young')}
              >
                {t('kin.askOnce.ageNo')}
              </button>
            </div>
            <ProfileMessage error={error} />
          </div>
        ) : step === 'young' ? (
          <div className="ask-once__body">
            <button
              type="button"
              className={deleteArmed ? 'btn btn-danger' : 'btn btn-ghost'}
              disabled={busy || !online}
              aria-busy={busy}
              onClick={() => void deleteAll()}
            >
              {deleteArmed ? t('kin.askOnce.youngDeleteConfirm') : t('kin.askOnce.youngDelete')}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => void signOut('local')}
            >
              {t('kin.askOnce.youngSignOut')}
            </button>
            <button
              type="button"
              className="link-btn"
              disabled={busy}
              onClick={() => {
                setDeleteArmed(false)
                setStep('age')
              }}
            >
              {t('kin.askOnce.youngBack')}
            </button>
            <ProfileMessage error={error} />
          </div>
        ) : step === 'name' ? (
          <form className="ask-once__body" noValidate onSubmit={(event) => void saveName(event)}>
            <div className="profile-field">
              <label className="profile-label" htmlFor={`${ids}-name`}>
                {t('profile.name')}
              </label>
              <div className="field">
                <input
                  id={`${ids}-name`}
                  name="name"
                  autoComplete="name"
                  autoCapitalize="words"
                  maxLength={NAME_MAX_LENGTH}
                  aria-invalid={nameMissing || undefined}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
            </div>
            {nameMissing ? <FormMessage error="enterName" /> : <ProfileMessage error={error} />}
            <button type="submit" className="btn btn-primary" disabled={busy || !online}>
              {t('kin.askOnce.continue')}
            </button>
          </form>
        ) : step === 'handle' ? (
          <form className="ask-once__body" noValidate onSubmit={(event) => void saveHandle(event)}>
            <div className="profile-field">
              <label className="profile-label" htmlFor={`${ids}-handle`}>
                {t('profile.handle')}
              </label>
              <div className="field">
                <span className="field__prefix" aria-hidden="true">
                  @
                </span>
                <input
                  ref={handleInput}
                  id={`${ids}-handle`}
                  name="handle"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={HANDLE_MAX_LENGTH}
                  aria-describedby={`${ids}-handle-note`}
                  aria-invalid={handleError || undefined}
                  value={handle}
                  onChange={(event) => setHandleText(typedHandle(event.target))}
                />
              </div>
              <div className="profile-note" id={`${ids}-handle-note`}>
                <p>{t('profile.handleHint')}</p>
                <p>{t('profile.handleFirstNote')}</p>
              </div>
            </div>
            <ProfileMessage error={error} />
            <button type="submit" className="btn btn-primary" disabled={busy || !online}>
              {t('kin.askOnce.continue')}
            </button>
          </form>
        ) : (
          <div className="ask-once__body">
            {/* Two equal answers: same size and style, neither chosen in advance (D13). */}
            <div className="ask-once__answers">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy || !online}
                onClick={() => void answer(true)}
              >
                {t('kin.askOnce.findYes')}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy || !online}
                onClick={() => void answer(false)}
              >
                {t('kin.askOnce.findNo')}
              </button>
            </div>
            <ProfileMessage error={error} />
            <p className="profile-note">{t('kin.askOnce.later')}</p>
          </div>
        )}
        {!online ? <p className="profile-note">{t('kin.offline')}</p> : null}
      </div>
    </div>
  )
}
