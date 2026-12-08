import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../components/toast/toastContext'
import type { KinErrorKey } from '../../lib/api/kin'
import { answerKinRequest, withdrawKinRequest, type KinRequest } from '../../lib/api/kinRequests'
import { useOnline } from '../../pwa/useOnline'
import { KinMessage } from './KinMessage'
import { RiderRow } from './RiderRow'
import type { KinRequestsState } from './useKinRequests'
import { useLongDate } from './useLongDate'

interface KinRequestsPanelProps {
  state: KinRequestsState
  reload: () => void
  /** Friends changed (a request accepted): the friends list asks again. */
  onFriendsChanged: () => void
}

/**
 * Home › Friends › Requests: requests waiting for the rider (Accept / Decline; a decline is
 * never shown to the sender) and the rider's own (Withdraw). A request the other rider declined
 * looks like any open one here: the database lists it the same way.
 */
export function KinRequestsPanel({ state, reload, onFriendsChanged }: KinRequestsPanelProps) {
  const { t } = useTranslation()

  if (state.status === 'loading') {
    return (
      <p className="kin-note" aria-busy="true">
        {t('kin.requests.loading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="kin-card card">
        <p className="form-msg" role="alert">
          {state.error === 'network' ? t('kin.errors.network') : t('kin.requests.loadFailed')}
        </p>
        <button type="button" className="btn btn-ghost" onClick={reload}>
          {t('kin.retry')}
        </button>
      </div>
    )
  }

  const { incoming, outgoing } = state.requests
  if (incoming.length === 0 && outgoing.length === 0) {
    return <p className="kin-note">{t('kin.requests.empty')}</p>
  }

  return (
    <>
      {incoming.length > 0 ? (
        <section className="kin-list" aria-labelledby="kin-incoming-title">
          <h2 id="kin-incoming-title" className="h-m">
            {t('kin.requests.incomingTitle')}
          </h2>
          <ul className="kin-list__items">
            {incoming.map((request) => (
              <IncomingRow
                key={request.id}
                request={request}
                onAnswered={(accepted) => {
                  reload()
                  if (accepted) onFriendsChanged()
                }}
              />
            ))}
          </ul>
        </section>
      ) : null}
      {outgoing.length > 0 ? (
        <section className="kin-list" aria-labelledby="kin-outgoing-title">
          <h2 id="kin-outgoing-title" className="h-m">
            {t('kin.requests.outgoingTitle')}
          </h2>
          <ul className="kin-list__items">
            {outgoing.map((request) => (
              <OutgoingRow key={request.id} request={request} onWithdrawn={reload} />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}

function IncomingRow({
  request,
  onAnswered,
}: {
  request: KinRequest
  onAnswered: (accepted: boolean) => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const longDate = useLongDate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<KinErrorKey | 'notPending' | null>(null)
  const name = request.displayName ?? t('kin.aRider')

  async function answer(accept: boolean) {
    setBusy(true)
    setError(null)
    const result = await answerKinRequest(request.id, accept)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    if (result.value === 'notPending') {
      setError('notPending')
      onAnswered(false)
      return
    }
    toast(
      result.value === 'kin'
        ? t('kin.accept.accepted', { name })
        : t('kin.requests.declined', { name }),
      { icon: result.value === 'kin' ? 'users' : 'check' },
    )
    onAnswered(result.value === 'kin')
  }

  return (
    <RiderRow rider={request} detail={t('kin.requests.sent', { date: longDate(request.sentAt) })}>
      <button
        type="button"
        className="btn btn-primary"
        disabled={!online || busy}
        aria-label={t('kin.requests.acceptLabel', { name })}
        onClick={() => void answer(true)}
      >
        {t('kin.requests.accept')}
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        disabled={!online || busy}
        aria-label={t('kin.requests.declineLabel', { name })}
        onClick={() => void answer(false)}
      >
        {t('kin.requests.decline')}
      </button>
      {error === 'notPending' ? (
        <p className="form-msg" role="alert">
          {t('kin.requests.notPending')}
        </p>
      ) : (
        <KinMessage error={error} />
      )}
    </RiderRow>
  )
}

function OutgoingRow({ request, onWithdrawn }: { request: KinRequest; onWithdrawn: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const longDate = useLongDate()
  const [busy, setBusy] = useState(false)
  const [armed, setArmed] = useState(false)
  const [error, setError] = useState<KinErrorKey | null>(null)
  const name = request.displayName ?? t('kin.aRider')

  async function withdraw() {
    // Two taps: the first says from when this rider can be asked again (decision P: the 30 days
    // count from when the request was sent, which is when it would have expired).
    if (!armed) {
      setArmed(true)
      return
    }
    setArmed(false)
    setBusy(true)
    setError(null)
    const result = await withdrawKinRequest(request.id)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    toast(t('kin.requests.withdrawn', { name }))
    onWithdrawn()
  }

  return (
    <RiderRow rider={request} detail={t('kin.requests.sent', { date: longDate(request.sentAt) })}>
      <button
        type="button"
        className={armed ? 'link-btn kin-row__remove is-armed' : 'link-btn'}
        disabled={!online || busy}
        aria-label={
          armed ? t('kin.requests.withdrawConfirm') : t('kin.requests.withdrawLabel', { name })
        }
        aria-describedby={armed ? `${request.id}-withdraw-wait` : undefined}
        onClick={() => void withdraw()}
        onBlur={() => setArmed(false)}
      >
        {armed ? t('kin.requests.withdrawConfirm') : t('kin.requests.withdraw')}
      </button>
      {armed ? (
        <p className="kin-note" id={`${request.id}-withdraw-wait`}>
          {t('kin.requests.withdrawWait', { name, date: longDate(request.expiresAt) })}
        </p>
      ) : null}
      <KinMessage error={error} />
    </RiderRow>
  )
}
