import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { nextAnswer, type Answered } from '../features/live/answered'
import { useKinVersion } from '../features/live/liveContext'
import { KinMessage } from '../features/kin/KinMessage'
import { RiderRow } from '../features/kin/RiderRow'
import { useLongDate } from '../features/kin/useLongDate'
import type { KinErrorKey } from '../lib/api/kin'
import { myBlockedRiders, unblockRider, type BlockedRider } from '../lib/api/kinRequests'
import { useOnline } from '../pwa/useOnline'
import './KinScreen.css'

type ListState =
  | { status: 'loading' }
  | { status: 'ready'; riders: BlockedRider[] }
  | { status: 'error'; error: KinErrorKey }

/** Settings › Privacy › Blocked riders (M3.3a, decision R): who I blocked, and Unblock. */
export function BlockedRidersScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()

  return (
    <SubScreen
      title={t('settings.privacy.blocked')}
      eyebrow={t('settings.privacy.title')}
      intro={t('settings.privacy.blockedIntro')}
      fallback={paths.privacy}
    >
      {status === 'signedIn' ? (
        <BlockedList />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('settings.privacy.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}

function BlockedList() {
  const { t } = useTranslation()
  const live = useKinVersion()
  const [attempt, setAttempt] = useState(0)
  const [answer, setAnswer] = useState<Answered<ListState> | null>(null)
  const state: ListState = answer?.state ?? { status: 'loading' }
  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    let current = true
    void myBlockedRiders().then((result) => {
      if (!current) return
      const state: ListState = result.ok
        ? { status: 'ready', riders: result.value }
        : { status: 'error', error: result.error }
      setAnswer((last) => nextAnswer(last, { question: `${attempt}`, state }))
    })
    return () => {
      current = false
    }
  }, [attempt, live])

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('settings.privacy.blockedLoading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <>
        <KinMessage error={state.error === 'network' ? 'network' : 'unknown'} />
        <p className="screen-note">{t('settings.privacy.blockedFailed')}</p>
        <button type="button" className="btn btn-ghost" onClick={reload}>
          {t('kin.retry')}
        </button>
      </>
    )
  }
  if (state.riders.length === 0) {
    return <p className="screen-note">{t('settings.privacy.blockedEmpty')}</p>
  }
  return (
    <ul className="kin-list__items">
      {state.riders.map((rider) => (
        <BlockedRow key={rider.id} rider={rider} onUnblocked={reload} />
      ))}
    </ul>
  )
}

function BlockedRow({ rider, onUnblocked }: { rider: BlockedRider; onUnblocked: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const longDate = useLongDate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<KinErrorKey | null>(null)
  const name = rider.displayName ?? t('kin.aRider')

  async function unblock() {
    setBusy(true)
    setError(null)
    const result = await unblockRider(rider.id)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    toast(t('kin.rider.unblocked', { name }))
    onUnblocked()
  }

  return (
    <RiderRow
      rider={rider}
      detail={t('settings.privacy.blockedOn', { date: longDate(rider.blockedAt) })}
    >
      <button
        type="button"
        className="link-btn"
        disabled={!online || busy}
        aria-label={t('settings.privacy.unblockLabel', { name })}
        onClick={() => void unblock()}
      >
        {t('settings.privacy.unblock')}
      </button>
      <KinMessage error={error} />
    </RiderRow>
  )
}
