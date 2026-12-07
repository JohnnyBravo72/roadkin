import { useTranslation } from 'react-i18next'
import { Navigate, useLocation } from 'react-router'
import type { NavDirectionState } from '../app/navDirection'
import { paths } from '../app/paths'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { KinMessage } from '../features/kin/KinMessage'
import { pendingRiderToken } from '../features/kin/pendingKin'
import { foundWithFrom } from '../features/kin/riderLink'
import { useOpenRiderLink } from '../features/kin/useOpenRiderLink'
import './KinScreen.css'

/**
 * Where a rider's personal link (/#rider=<token>) is answered: signed in, it opens that rider's
 * screen; a guest is asked to sign in, and the link waits. A link that leads nowhere gets one
 * plain line, whatever the reason (reset, unknown, the rider chose Nobody, a block).
 */
export function RiderLinkScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()
  const { state } = useLocation()
  const token = foundWithFrom(state) ?? null
  const link = useOpenRiderLink(status === 'signedIn' ? token : null)

  if (status === 'signedIn' && link.status !== 'opening') {
    // Nothing to open: the screen was reached without a link. (One still waiting is on its way
    // here: PendingKinRedirect.)
    if (token === null && pendingRiderToken() === null) return <GoTo path={paths.kin} />
    if (link.status === 'own') return <GoTo path={paths.kinQr} />
  }

  return (
    <SubScreen
      title={link.status === 'unavailable' ? t('kin.rider.unavailable') : t('kin.title')}
      fallback={paths.kin}
    >
      {status === 'signedOut' ? (
        <SignInFirst text={pendingRiderToken() ? t('kin.link.signIn') : t('kin.signInFirst')} />
      ) : link.status === 'opening' ? (
        <p className="kin-note" aria-busy="true">
          {t('kin.rider.loading')}
        </p>
      ) : link.status === 'error' ? (
        <div className="card kin-card">
          <KinMessage error={link.error} />
          <button type="button" className="btn btn-ghost" onClick={link.retry}>
            {t('kin.retry')}
          </button>
        </div>
      ) : null}
    </SubScreen>
  )
}

function GoTo({ path }: { path: string }) {
  return <Navigate to={path} replace state={{ navDirection: 'none' } satisfies NavDirectionState} />
}
