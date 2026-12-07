import type { ParseKeys } from 'i18next'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import {
  openKinInvite,
  type KinApiResult,
  type KinErrorKey,
  type KinInviteOpened,
} from '../../lib/api/kin'
import { answerKinRequest } from '../../lib/api/kinRequests'
import { useOnline } from '../../pwa/useOnline'
import { Avatar } from '../profile/Avatar'
import { KinMessage } from './KinMessage'
import { clearPendingKinCode } from './pendingKin'

// One opening per code: opening uses the invite up (it becomes the inviter's request) and a code
// that doesn't work counts as a failed try, so the screen must not ask twice (React runs effects
// twice in development, and the card mounts again on return).
const openings = new Map<string, Promise<KinApiResult<KinInviteOpened>>>()

function openOnce(code: string) {
  let opening = openings.get(code)
  if (!opening) {
    opening = openKinInvite(code)
    openings.set(code, opening)
    void opening.then((result) => {
      // An opening that didn't reach the database may be tried again.
      if (!result.ok) openings.delete(code)
      // Used up: after a reload the request waits in Requests instead.
      else if (result.value.inviter) clearPendingKinCode()
    })
  }
  return opening
}

type CardState =
  | { step: 'checking' }
  | { step: 'failed'; error: KinErrorKey }
  | { step: 'answered'; answer: KinInviteOpened }
  | { step: 'notPending' }

interface KinAcceptCardProps {
  code: string
  /** The rider is done with this code; `changed`: their requests or friends changed. */
  onDone: (changed: boolean) => void
}

/**
 * Home › Friends: an invite link or a typed code (decision T). Opening it turns it into the
 * inviter's request, answered here with Accept / Decline like any other (or in Requests later);
 * or it makes them friends at once if the rider had asked the inviter already.
 */
export function KinAcceptCard({ code, onDone }: KinAcceptCardProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ code: string; attempt: number; card: CardState } | null>(
    null,
  )
  const [busy, setBusy] = useState(false)
  const [answerError, setAnswerError] = useState<KinErrorKey | null>(null)

  useEffect(() => {
    let current = true
    void openOnce(code).then((result) => {
      if (!current) return
      setState({
        code,
        attempt,
        card: result.ok
          ? { step: 'answered', answer: result.value }
          : { step: 'failed', error: result.error },
      })
    })
    return () => {
      current = false
    }
  }, [code, attempt])

  const card: CardState =
    state?.code === code && state.attempt === attempt ? state.card : { step: 'checking' }

  function finish(changed: boolean) {
    openings.delete(code)
    onDone(changed)
  }

  const nameOf = (answer: KinInviteOpened) => answer.inviter?.displayName ?? t('kin.aRider')

  async function answer(opened: KinInviteOpened, accept: boolean) {
    if (!opened.inviter) return
    setBusy(true)
    setAnswerError(null)
    const result = await answerKinRequest(opened.inviter.id, accept)
    setBusy(false)
    if (!result.ok) {
      setAnswerError(result.error)
      return
    }
    if (result.value === 'notPending') {
      setState({ code, attempt, card: { step: 'notPending' } })
      return
    }
    toast(
      result.value === 'kin'
        ? t('kin.accept.accepted', { name: nameOf(opened) })
        : t('kin.requests.declined', { name: nameOf(opened) }),
      { icon: result.value === 'kin' ? 'users' : 'check' },
    )
    finish(true)
  }

  return (
    <section
      className="card kin-card kin-accept"
      aria-labelledby="kin-accept-label"
      aria-live="polite"
    >
      <span id="kin-accept-label" className="eyebrow">
        {t('kin.accept.eyebrow')}
      </span>
      {card.step === 'checking' ? (
        <p className="kin-note" aria-busy="true">
          {t('kin.accept.checking')}
        </p>
      ) : card.step === 'failed' ? (
        <>
          <KinMessage error={card.error} />
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!online}
            onClick={() => setAttempt((n) => n + 1)}
          >
            {t('kin.retry')}
          </button>
        </>
      ) : card.step === 'notPending' ? (
        <>
          <h2 className="kin-accept__why">{t('kin.requests.notPending')}</h2>
          <button type="button" className="btn btn-ghost" onClick={() => finish(true)}>
            {t('kin.accept.done')}
          </button>
        </>
      ) : card.answer.result === 'ok' ? (
        <>
          <div className="kin-accept__who">
            <Avatar />
            <div className="kin-accept__text">
              <h2 className="h-m">{t('kin.accept.invitedYou', { name: nameOf(card.answer) })}</h2>
              {card.answer.inviter?.bikeModel ? (
                <p className="kin-row__bike">
                  <Icon name="moto" />
                  {card.answer.inviter.bikeModel}
                </p>
              ) : null}
            </div>
          </div>
          <p className="kin-note">{t('kin.accept.explain')}</p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!online || busy}
            aria-busy={busy}
            onClick={() => void answer(card.answer, true)}
          >
            <Icon name="users" />
            {busy ? t('kin.accept.accepting') : t('kin.accept.accept')}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!online || busy}
            onClick={() => void answer(card.answer, false)}
          >
            {t('kin.accept.decline')}
          </button>
          {!online ? <p className="kin-note">{t('kin.offline')}</p> : null}
          <KinMessage error={answerError} />
        </>
      ) : card.answer.result === 'kin' ? (
        <>
          <h2 className="kin-accept__why">
            {t('kin.accept.accepted', { name: nameOf(card.answer) })}
          </h2>
          <button type="button" className="btn btn-ghost" onClick={() => finish(true)}>
            {t('kin.accept.done')}
          </button>
        </>
      ) : (
        <>
          <h2 className="kin-accept__why">
            {card.answer.result === 'alreadyKin'
              ? t('kin.accept.alreadyKin', { name: nameOf(card.answer) })
              : t(`kin.accept.${card.answer.result}` as ParseKeys)}
          </h2>
          <button type="button" className="btn btn-ghost" onClick={() => finish(false)}>
            {t('kin.accept.done')}
          </button>
        </>
      )}
    </section>
  )
}
