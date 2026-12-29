import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import { kinTabPath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { sheetIdOf } from '../components/sheet/sheetHistory'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { KinMessage } from '../features/kin/KinMessage'
import { QrScanner, type ScannerProblem } from '../features/kin/QrScanner'
import { riderTokenFromScan } from '../features/kin/riderLink'
import { useOpenRiderLink } from '../features/kin/useOpenRiderLink'
import { appRoot } from '../lib/appRoot'
import { inNativeApp } from '../lib/nativeApp'
import { usePageVisible } from '../lib/usePageVisible'
import { useOnline } from '../pwa/useOnline'
import './KinScreen.css'

/**
 * Home › Friends › Scan (RK-159): the camera inside the app reads another rider's QR and opens
 * that rider, where Add friend sends a request. Only RoadKin riders' codes do anything.
 */
export function ScanScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()

  return (
    <SubScreen title={t('kin.scan.title')} eyebrow={t('kin.title')} fallback={paths.kin}>
      {status === 'signedIn' ? (
        <Scan />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('kin.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}

/** How long "That isn't a RoadKin rider's QR" stays after the code was last seen. */
const STRANGER_NOTE_MS = 3000

function Scan() {
  const { t } = useTranslation()
  const online = useOnline()
  const visible = usePageVisible()
  // SOS (or any sheet) is open over the camera: nothing is read meanwhile.
  const paused = sheetIdOf(useLocation().state) !== undefined
  const [token, setToken] = useState<string | null>(null)
  const [problem, setProblem] = useState<ScannerProblem | null>(null)
  // When a QR that isn't a rider's was last in front of the camera.
  const [strangerAt, setStrangerAt] = useState<number | null>(null)
  const link = useOpenRiderLink(token)

  useEffect(() => {
    if (strangerAt === null) return
    const timer = window.setTimeout(() => setStrangerAt(null), STRANGER_NOTE_MS)
    return () => window.clearTimeout(timer)
  }, [strangerAt])

  function onText(text: string) {
    const found = riderTokenFromScan(text, appRoot())
    setStrangerAt(found === null ? Date.now() : null)
    if (found !== null) setToken(found)
  }

  function again() {
    setToken(null)
    setProblem(null)
    setStrangerAt(null)
  }

  if (problem !== null) return <ScanProblem problem={problem} onRetry={again} />

  if (token !== null) {
    return (
      <section className="card kin-card" aria-live="polite">
        {link.status === 'opening' ? (
          <p className="kin-note" aria-busy="true">
            {t('kin.rider.loading')}
          </p>
        ) : (
          <>
            {link.status === 'error' ? <KinMessage error={link.error} /> : null}
            {link.status === 'unavailable' ? <p>{t('kin.rider.unavailable')}</p> : null}
            {link.status === 'own' ? <p>{t('kin.scan.own')}</p> : null}
            <button type="button" className="btn btn-primary" onClick={again}>
              <Icon name="camera" />
              {t('kin.scan.again')}
            </button>
          </>
        )}
      </section>
    )
  }

  if (!online) return <p className="kin-note">{t('kin.offline')}</p>

  return (
    <>
      {/* In the background the camera is off; back in front it starts again. */}
      {visible ? <QrScanner paused={paused} onText={onText} onProblem={setProblem} /> : null}
      <p className="kin-note">{t('kin.scan.hint')}</p>
      <div aria-live="polite">
        {strangerAt !== null ? (
          <p className="form-msg">
            <Icon name="alert" />
            {t('kin.scan.notRider')}
          </p>
        ) : null}
      </div>
    </>
  )
}

/** The camera can't be used: why, what to do about it, and the other way to find a rider. */
function ScanProblem({ problem, onRetry }: { problem: ScannerProblem; onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <section className="card kin-card">
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t(`kin.scan.problem.${problem}`)}
      </p>
      {problem === 'denied' ? (
        inNativeApp() ? (
          <p className="kin-note">{t('kin.scan.allowApp')}</p>
        ) : (
          <>
            <p className="kin-note">
              {t('kin.scan.allowAndroid', { site: window.location.hostname })}
            </p>
            <p className="kin-note">{t('kin.scan.allowIphone')}</p>
          </>
        )
      ) : null}
      <button type="button" className="btn btn-primary" onClick={onRetry}>
        {t('kin.retry')}
      </button>
      <Link to={kinTabPath('find')} className="btn btn-ghost">
        <Icon name="search" />
        {t('kin.scan.find')}
      </Link>
    </section>
  )
}
