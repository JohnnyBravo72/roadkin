import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { BackButton } from '../components/BackButton'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { KinAcceptCard } from '../features/kin/KinAcceptCard'
import { KinCodeForm } from '../features/kin/KinCodeForm'
import { KinInviteCard } from '../features/kin/KinInviteCard'
import { KinList } from '../features/kin/KinList'
import { clearPendingKinCode, pendingKinCode } from '../features/kin/pendingKin'
import { useMyKin } from '../features/kin/useMyKin'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import './KinScreen.css'

/** Garage › Kin (RK-155): answer an invite, invite a rider, type a code, my Kin. */
export function KinScreen() {
  const { t } = useTranslation()
  useDocumentTitle(t('kin.title'))
  const { status } = useAuth()

  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={paths.garage} />
      </div>
      <header className="kin-head">
        <span className="eyebrow">{t('kin.eyebrow')}</span>
        <h1 className="h-l">{t('kin.title')}</h1>
        <p className="kin-head__intro">{t('kin.intro')}</p>
      </header>
      {status === 'signedIn' ? (
        <KinManager />
      ) : status === 'signedOut' ? (
        <SignInFirst text={pendingKinCode() ? t('kin.signInToAccept') : t('kin.signInFirst')} />
      ) : null}
    </div>
  )
}

function KinManager() {
  // The code being answered: from an invite link, or typed below.
  const [code, setCode] = useState<string | null>(() => pendingKinCode())
  const { state, reload } = useMyKin()

  function done(accepted: boolean) {
    clearPendingKinCode()
    setCode(null)
    if (accepted) reload()
  }

  return (
    <div className="kin-stack">
      {code ? <KinAcceptCard key={code} code={code} onDone={done} /> : null}
      <KinInviteCard />
      <KinCodeForm onCode={setCode} />
      <KinList state={state} reload={reload} />
    </div>
  )
}
