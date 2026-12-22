import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { paths, riderPath } from '../app/paths'
import { BackButton } from '../components/BackButton'
import { Icon } from '../components/icons/Icon'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { useSosVersion } from '../features/live/liveContext'
import { Avatar } from '../features/profile/Avatar'
import { ReportButton } from '../features/report/ReportSheet'
import { directionsUrl, mapsAppFor } from '../features/rideOut/directions'
import { SosStatus } from '../features/sos/SosStatus'
import { reportRider } from '../lib/api/reports'
import { answerHelpRequest, helpRequest, mySos, type HelpRequest, type MySos } from '../lib/api/sos'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useOnline } from '../pwa/useOnline'
import './KinScreen.css'
import '../components/sos/Sos.css'

type State =
  | { status: 'loading' }
  | { status: 'friend'; request: HelpRequest }
  | { status: 'mine'; sos: MySos }
  | { status: 'none' }
  | { status: 'error' }

const ETAS = [15, 30, 60] as const

/**
 * An SOS (/help/<id>, M6 task 6; the project owner's rules of 22 Dec 2026): for a friend it
 * reached, who, their bike, what happened and, only while it is active, the exact place with
 * Directions; "I'm coming" with an ETA, or "Can't now"; Report. For its sender, how it stands.
 * Anyone else, or across a block, gets "can't be opened". The friend's own position is never
 * asked for (D44).
 */
export function HelpScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()
  const { sosId = '' } = useParams()
  useDocumentTitle(t('help.pageTitle'))

  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={paths.home} />
      </div>
      {status === 'signedIn' ? (
        <Help sosId={sosId} />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('help.signInFirst')} />
      ) : null}
    </div>
  )
}

function Help({ sosId }: { sosId: string }) {
  const { t } = useTranslation()
  const live = useSosVersion()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<State>({ status: 'loading' })
  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    let current = true
    void Promise.all([helpRequest(sosId), mySos()]).then(([request, own]) => {
      if (!current) return
      if (request.ok && request.value) return setState({ status: 'friend', request: request.value })
      if (own.ok && own.value?.id === sosId) return setState({ status: 'mine', sos: own.value })
      setState((last) =>
        request.ok && own.ok
          ? { status: 'none' }
          : last.status === 'loading'
            ? { status: 'error' }
            : last,
      )
    })
    return () => {
      current = false
    }
  }, [sosId, attempt, live])

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('help.loading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="kin-stack">
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('help.failed')}
        </p>
        <button type="button" className="btn btn-ghost" onClick={reload}>
          {t('help.retry')}
        </button>
      </div>
    )
  }
  if (state.status === 'none') {
    return (
      <div className="kin-stack">
        <h1 className="h-l">{t('help.unavailable')}</h1>
        <p className="screen-note">{t('help.unavailableText')}</p>
      </div>
    )
  }
  if (state.status === 'mine') {
    return (
      <div className="kin-stack">
        <h1 className="h-l">{t('help.mine')}</h1>
        {state.sos.phones === 0 && state.sos.status === 'active' ? (
          <a className="btn btn-sos sos-call" href="tel:112">
            <Icon name="sos" />
            {t('sos.call112')}
          </a>
        ) : null}
        <SosStatus sos={state.sos} onChanged={reload} />
      </div>
    )
  }
  return <FriendView request={state.request} onChanged={reload} />
}

function FriendView({ request, onChanged }: { request: HelpRequest; onChanged: () => void }) {
  const { t, i18n } = useTranslation()
  const name = request.name ?? t('kin.aRider')
  const active = request.status === 'active'
  const time = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-GB' : i18n.language, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(request.at))

  return (
    <div className="kin-stack help">
      <header className="help__who">
        <Avatar path={request.avatarPath} size="l" />
        <div>
          <h1 className="h-l">{t(request.urgent ? 'help.urgentTitle' : 'help.title', { name })}</h1>
          <p className="screen-note">
            {t(`sos.what.${request.category}`)} · <time dateTime={request.at}>{time}</time>
          </p>
          {request.bikeModel ? (
            <p className="screen-note help__bike">
              <Icon name="moto" />
              {request.bikeModel}
            </p>
          ) : null}
        </div>
      </header>

      {!active ? (
        <p className="screen-text" role="status">
          {t(request.status === 'ok' ? 'help.endedOk' : 'help.endedByItself', { name })}
        </p>
      ) : (
        <>
          {request.place ? <Place request={request} name={name} /> : null}
          {request.urgent ? (
            <p className="screen-note">
              {t('help.call112')}{' '}
              <a href="tel:112" className="link-btn">
                112
              </a>
            </p>
          ) : null}
          <Answer request={request} onChanged={onChanged} />
        </>
      )}

      <div className="help__report">
        <ReportButton
          label={t('report.rider', { name })}
          send={(reason, note) => reportRider(request.riderId, reason, note)}
        />
        <Link to={riderPath(request.riderId)} className="link-btn">
          {t('help.riderScreen', { name })}
        </Link>
      </div>
    </div>
  )
}

/** The exact place, only while it is active: the Plus Code, how close, and Directions. */
function Place({ request, name }: { request: HelpRequest; name: string }) {
  const { t } = useTranslation()
  const place = request.place
  if (!place) return null
  const app = mapsAppFor(navigator.userAgent, navigator.maxTouchPoints)
  return (
    <section className="card kin-card" aria-labelledby="help-where">
      <h2 className="eyebrow" id="help-where">
        {t('help.where')}
      </h2>
      {place.plusCode ? <p className="help__code">{place.plusCode}</p> : null}
      {place.accuracyM !== null ? (
        <p className="screen-note">{t('help.accuracy', { count: place.accuracyM })}</p>
      ) : null}
      <a
        className="btn btn-primary"
        href={directionsUrl([place.lng, place.lat], name, app)}
        target="_blank"
        rel="noopener noreferrer"
      >
        <Icon name="route" />
        {t('help.directions')}
      </a>
    </section>
  )
}

/** "I'm coming" with an ETA, or "Can't now"; it can be changed while the request is open. */
function Answer({ request, onChanged }: { request: HelpRequest; onChanged: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [busy, setBusy] = useState(false)

  async function send(answer: 'coming' | 'cantHelp', eta: number | null = null) {
    setBusy(true)
    const result = await answerHelpRequest(request.id, answer, eta)
    setBusy(false)
    if (!result.ok) return toast(t(`kin.errors.${result.error}`), { icon: 'alert' })
    if (result.value === 'ended') toast(t('help.alreadyEnded'), { icon: 'info' })
    else if (result.value === 'done') toast(t('help.answered'), { icon: 'check' })
    onChanged()
  }

  return (
    <section className="kin-stack" aria-labelledby="help-answer">
      <h2 className="eyebrow" id="help-answer">
        {t('help.answerTitle')}
      </h2>
      {request.myAnswer ? (
        <p className="screen-text" role="status">
          {request.myAnswer === 'cantHelp'
            ? t('help.youCant')
            : request.myEtaMin
              ? t('help.youComeIn', { count: request.myEtaMin })
              : t('help.youCome')}
        </p>
      ) : null}
      <div className="sos-choices" role="group" aria-label={t('help.comingIn')}>
        {ETAS.map((eta) => (
          <button
            key={eta}
            type="button"
            className="sos-choice"
            aria-pressed={request.myAnswer === 'coming' && request.myEtaMin === eta}
            disabled={busy || !online}
            onClick={() => void send('coming', eta)}
          >
            {t('help.eta', { count: eta })}
          </button>
        ))}
        <button
          type="button"
          className="sos-choice"
          aria-pressed={request.myAnswer === 'coming' && request.myEtaMin === null}
          disabled={busy || !online}
          onClick={() => void send('coming')}
        >
          {t('help.comingNoEta')}
        </button>
      </div>
      <button
        type="button"
        className="btn btn-ghost"
        aria-pressed={request.myAnswer === 'cantHelp'}
        disabled={busy || !online}
        onClick={() => void send('cantHelp')}
      >
        {t('help.cant')}
      </button>
    </section>
  )
}
