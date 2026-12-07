import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useSheet } from '../components/sheet/sheetContext'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { KinMessage } from '../features/kin/KinMessage'
import { riderLink } from '../features/kin/riderLink'
import { RiderQr } from '../features/kin/RiderQr'
import { useMyRiderLink } from '../features/kin/useMyRiderLink'
import { useMyProfile } from '../features/profile/useMyProfile'
import type { KinErrorKey } from '../lib/api/kin'
import { resetRiderLink } from '../lib/api/kinRequests'
import { appRoot } from '../lib/appRoot'
import { useOnline } from '../pwa/useOnline'
import './KinScreen.css'

/**
 * Home › Friends › My QR (RK-159, decision S): the rider's QR and @handle, their personal link to
 * share or copy, and Reset. Whoever opens it can send a request; nobody becomes a friend by it.
 */
export function MyQrScreen() {
  const { t } = useTranslation()
  const { status, user } = useAuth()

  return (
    <SubScreen
      title={t('kin.qr.title')}
      eyebrow={t('kin.title')}
      intro={status === 'signedIn' ? t('kin.qr.intro') : undefined}
      fallback={paths.kin}
    >
      {status === 'signedIn' && user ? (
        <MyQr riderId={user.id} />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('kin.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}

function MyQr({ riderId }: { riderId: string }) {
  const { t } = useTranslation()
  const profile = useMyProfile(riderId)
  const link = useMyRiderLink()

  if (profile.state.status === 'error' || link.state.status === 'error') {
    const offline =
      (profile.state.status === 'error' && profile.state.error === 'network') ||
      (link.state.status === 'error' && link.state.error === 'network')
    const retry = () => {
      if (profile.state.status === 'error') profile.retry()
      if (link.state.status === 'error') link.retry()
    }
    return (
      <div className="card kin-card">
        <KinMessage error={offline ? 'network' : 'unknown'} />
        <p className="kin-note">{t('kin.qr.loadFailed')}</p>
        <button type="button" className="btn btn-ghost" onClick={retry}>
          {t('kin.retry')}
        </button>
      </div>
    )
  }
  if (profile.state.status === 'loading' || link.state.status === 'loading') {
    return (
      <p className="kin-note" aria-busy="true">
        {t('kin.qr.loading')}
      </p>
    )
  }

  // Nobody can reach a rider who chose Nobody, by QR either: no code that wouldn't work.
  if (profile.state.profile.findableBy === 'nobody') {
    return (
      <div className="card kin-card">
        <p className="kin-note">{t('kin.qr.nobody')}</p>
        <Link to={paths.privacyFind} className="btn btn-ghost">
          {t('settings.privacy.find')}
        </Link>
      </div>
    )
  }

  return (
    <QrCard
      handle={profile.state.profile.handle}
      token={link.state.token}
      onReset={link.setToken}
    />
  )
}

interface QrCardProps {
  handle: string
  token: string
  onReset: (token: string) => void
}

function QrCard({ handle, token, onReset }: QrCardProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const sheet = useSheet()
  const online = useOnline()
  const link = riderLink(token, appRoot())
  const canShare = typeof navigator.share === 'function'

  async function share() {
    try {
      await navigator.share({ text: t('kin.qr.shareText', { link }) })
    } catch {
      // Closed without sharing, or the phone refused: Copy link is still there.
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      toast(t('kin.qr.copied'), { icon: 'copy' })
    } catch {
      toast(t('kin.qr.copyFailed'), { icon: 'alert' })
    }
  }

  return (
    <>
      <section className="card kin-card qr-card">
        <RiderQr text={link} label={t('kin.qr.label')} />
        <span className="qr-card__handle">@{handle}</span>
      </section>
      {canShare ? (
        <button type="button" className="btn btn-primary" onClick={() => void share()}>
          <Icon name="share" />
          {t('kin.qr.share')}
        </button>
      ) : null}
      <button type="button" className="btn btn-ghost" onClick={() => void copy()}>
        <Icon name="copy" />
        {t('kin.qr.copy')}
      </button>
      <button
        type="button"
        className="link-btn rider-block"
        disabled={!online}
        onClick={() =>
          sheet.open(<ResetSheet onReset={onReset} />, { label: t('kin.qr.resetTitle') })
        }
      >
        {t('kin.qr.reset')}
      </button>
      {!online ? <p className="kin-note">{t('kin.offline')}</p> : null}
    </>
  )
}

/** The confirm step: what a reset does, before anything happens. */
function ResetSheet({ onReset }: { onReset: (token: string) => void }) {
  const { t } = useTranslation()
  const { close } = useSheet()
  const toast = useToast()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<KinErrorKey | null>(null)

  async function reset() {
    setBusy(true)
    setError(null)
    const result = await resetRiderLink()
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onReset(result.value)
    close()
    toast(t('kin.qr.resetDone'), { icon: 'qr' })
  }

  return (
    <div className="wrap kin-sheet">
      <h2 className="h-m">{t('kin.qr.resetTitle')}</h2>
      <p className="kin-note">{t('kin.qr.resetText')}</p>
      <button
        type="button"
        className="btn btn-primary"
        disabled={!online || busy}
        aria-busy={busy}
        onClick={() => void reset()}
      >
        {busy ? t('kin.qr.resetting') : t('kin.qr.resetConfirm')}
      </button>
      <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
        {t('kin.rider.cancel')}
      </button>
      <KinMessage error={error} />
    </div>
  )
}
