import type { ParseKeys } from 'i18next'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import {
  acceptKinInvite,
  peekKinInvite,
  type KinApiResult,
  type KinCodeAnswer,
  type KinErrorKey,
} from '../../lib/api/kin'
import { useOnline } from '../../pwa/useOnline'
import { Avatar } from '../profile/Avatar'
import { KinMessage } from './KinMessage'

// One look per code: a code that doesn't work counts as a failed try, so the screen must not
// ask twice (React runs effects twice in development, and the card mounts again on return).
const looks = new Map<string, Promise<KinApiResult<KinCodeAnswer>>>()

function lookOnce(code: string) {
  let look = looks.get(code)
  if (!look) {
    look = peekKinInvite(code)
    looks.set(code, look)
    // A look that didn't reach the database may be tried again.
    void look.then((result) => {
      if (!result.ok) looks.delete(code)
    })
  }
  return look
}

type CardState =
  | { step: 'checking' }
  | { step: 'failed'; error: KinErrorKey }
  | { step: 'answered'; answer: KinCodeAnswer }

interface KinAcceptCardProps {
  code: string
  /** The rider is done with this code: accepted, declined, or read why it doesn't work. */
  onDone: (accepted: boolean) => void
}

/** Home › Friends: who sent the code, and Add as friend / Not now (or why it doesn't work). */
export function KinAcceptCard({ code, onDone }: KinAcceptCardProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ code: string; attempt: number; card: CardState } | null>(
    null,
  )
  const [busy, setBusy] = useState(false)
  const [acceptError, setAcceptError] = useState<KinErrorKey | null>(null)

  useEffect(() => {
    let current = true
    void lookOnce(code).then((result) => {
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

  function finish(accepted: boolean) {
    looks.delete(code)
    onDone(accepted)
  }

  async function accept() {
    setBusy(true)
    setAcceptError(null)
    const result = await acceptKinInvite(code)
    setBusy(false)
    if (!result.ok) {
      setAcceptError(result.error)
      return
    }
    const answer = result.value
    if (answer.result === 'ok') {
      toast(t('kin.accept.accepted', { name: nameOf(answer) }), { icon: 'users' })
      finish(true)
      return
    }
    // Used, expired or the limit reached in the meantime: say why instead.
    setState({ code, attempt, card: { step: 'answered', answer } })
  }

  const nameOf = (answer: KinCodeAnswer) => answer.inviter?.displayName ?? t('kin.aRider')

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
            onClick={() => void accept()}
          >
            <Icon name="users" />
            {busy ? t('kin.accept.accepting') : t('kin.accept.accept')}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => finish(false)}
          >
            {t('kin.accept.notNow')}
          </button>
          {!online ? <p className="kin-note">{t('kin.offline')}</p> : null}
          <KinMessage error={acceptError} />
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
