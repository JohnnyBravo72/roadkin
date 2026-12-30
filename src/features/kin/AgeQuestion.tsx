import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { Icon } from '../../components/icons/Icon'
import { setAgeQuestion } from '../../lib/ageQuestion'
import { useOnline } from '../../pwa/useOnline'
import { useAuth } from '../auth/authContext'
import { AgeSteps } from './AgeSteps'
import './AgeQuestion.css'

/**
 * "Are you 16 or older?" for a rider who hasn't said so yet and now joins, posts, invites or writes
 * (project owner, 30 Dec 2026; lib/ageQuestion.ts). It opens over whatever they were doing, also an
 * open sheet, and after a yes that goes on by itself. Closing it only leaves that undone.
 */
export function AgeQuestion() {
  const [answer, setAnswer] = useState<((yes: boolean) => void) | null>(null)

  useEffect(
    () =>
      setAgeQuestion(
        () =>
          new Promise<boolean>((resolve) => {
            setAnswer(() => (yes: boolean) => {
              setAnswer(null)
              resolve(yes)
            })
          }),
      ),
    [],
  )

  return answer ? <Question onAnswer={answer} /> : null
}

function Question({ onAnswer }: { onAnswer: (yes: boolean) => void }) {
  const { t } = useTranslation()
  const { status } = useAuth()
  const { key } = useLocation()
  const online = useOnline()
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [young, setYoung] = useState(false)
  const [openedOn] = useState(key)

  // The browser's own dialog: above an open sheet, and nothing under it can be reached.
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  // Each step starts with its heading in focus, so a screen reader reads the question.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [young])
  // Back, or signed out: there is nothing left to answer.
  const over = key !== openedOn || status === 'signedOut'
  useEffect(() => {
    if (over) onAnswer(false)
  }, [over, onAnswer])

  const step = young ? 'young' : 'age'
  return (
    <dialog
      ref={dialog}
      className="age-question"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onAnswer(false)
      }}
      // A browser may close it without asking first (a second Back or Escape in a row).
      onClose={() => {
        if (!dialog.current?.open) onAnswer(false)
      }}
    >
      <div className="wrap">
        <div className="age-question__head">
          <h2 className="h-l" id={titleId} ref={heading} tabIndex={-1}>
            {t(`kin.askOnce.${step}Title`)}
          </h2>
          <button
            type="button"
            className="iconbtn"
            aria-label={t('kin.askOnce.close')}
            onClick={() => onAnswer(false)}
          >
            <Icon name="x" />
          </button>
        </div>
        <p>{t(`kin.askOnce.${step}Text`)}</p>
        <AgeSteps young={young} onYoung={setYoung} onConfirmed={() => onAnswer(true)} />
        {!online ? <p className="profile-note">{t('kin.offline')}</p> : null}
      </div>
    </dialog>
  )
}
