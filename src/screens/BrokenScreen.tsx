import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router'
import type { NavDirectionState } from '../app/navDirection'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useRecording } from '../features/recording/recordingContext'
import './BrokenScreen.css'

/**
 * A screen that broke (M13 task 4). It takes only that screen's place: SOS, the tab bar and a
 * recording carry on. Try again opens the same address afresh, which clears the fault. Reload helps
 * when a part of the app couldn't be downloaded; it would interrupt a recording, so not then.
 */
export function BrokenScreen() {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const { recording } = useRecording()
  return (
    <SubScreen title={t('broken.title')} fallback={paths.home}>
      <p role="alert">{t('broken.text')}</p>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() =>
          void navigate(location, {
            replace: true,
            state: { navDirection: 'none' } satisfies NavDirectionState,
          })
        }
      >
        {t('broken.retry')}
      </button>
      {recording ? null : (
        <button type="button" className="btn btn-ghost" onClick={() => window.location.reload()}>
          {t('broken.reload')}
        </button>
      )}
      <Link to={paths.home} className="btn btn-ghost">
        {t('broken.home')}
      </Link>
    </SubScreen>
  )
}

/** The whole app broke, SOS with it: so Call 112 is here, and works without anything of ours. */
export function BrokenApp() {
  const { t } = useTranslation()
  return (
    <div className="app-shell app-shell--bare">
      <main className="broken-app kin-stack">
        <h1 className="h-l">{t('broken.appTitle')}</h1>
        <p role="alert">{t('broken.appText')}</p>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          {t('broken.reload')}
        </button>
        <a className="btn btn-sos" href="tel:112">
          <Icon name="sos" />
          {t('sos.call112')}
        </a>
      </main>
    </div>
  )
}
