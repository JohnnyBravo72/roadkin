import { useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { paths, type KinTab } from '../app/paths'
import { BackButton } from '../components/BackButton'
import { Icon } from '../components/icons/Icon'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { useSheet } from '../components/sheet/sheetContext'
import { InviteSheet } from '../features/kin/InviteSheet'
import { KinAcceptCard } from '../features/kin/KinAcceptCard'
import { KinFindPanel } from '../features/kin/KinFindPanel'
import { KinList } from '../features/kin/KinList'
import { KinRequestsPanel } from '../features/kin/KinRequestsPanel'
import { clearPendingKinCode, pendingKinCode } from '../features/kin/pendingKin'
import { useKinRequests } from '../features/kin/useKinRequests'
import { useMyKin } from '../features/kin/useMyKin'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import './KinScreen.css'

const TABS: readonly KinTab[] = ['friends', 'requests', 'find']

function tabFrom(value: string | null): KinTab {
  return TABS.find((tab) => tab === value) ?? 'friends'
}

/**
 * Home › Friends (RK-155…RK-160; code name Kin): an invite being answered on top, Invite a friend, My QR and
 * Scan, then three sections (DESIGN.md): My friends, Requests (with the count waiting), Find. The section is in
 * the address (?tab=), so Home's badge can open Requests and Back leaves the screen.
 */
export function KinScreen() {
  const { t } = useTranslation()
  useDocumentTitle(t('kin.title'))
  const { status } = useAuth()

  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={paths.home} />
      </div>
      <header className="kin-head">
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
  const { t } = useTranslation()
  const sheet = useSheet()
  const [search, setSearch] = useSearchParams()
  const tab = tabFrom(search.get('tab'))
  const tabRefs = useRef(new Map<KinTab, HTMLButtonElement>())
  // The code being answered: from an invite link, or typed in Find.
  const [code, setCode] = useState<string | null>(() => pendingKinCode())
  const friends = useMyKin()
  const requests = useKinRequests()
  const waiting = requests.state.status === 'ready' ? requests.state.requests.incoming.length : 0

  function select(next: KinTab, focus = false) {
    setSearch(next === 'friends' ? {} : { tab: next }, { replace: true })
    if (focus) tabRefs.current.get(next)?.focus()
  }

  // Arrow keys move between the sections (WAI-ARIA tabs), Home and End to the first and last.
  function onKeyDown(event: KeyboardEvent) {
    const at = TABS.indexOf(tab)
    const to =
      event.key === 'ArrowRight'
        ? TABS[(at + 1) % TABS.length]
        : event.key === 'ArrowLeft'
          ? TABS[(at + TABS.length - 1) % TABS.length]
          : event.key === 'Home'
            ? TABS[0]
            : event.key === 'End'
              ? TABS[TABS.length - 1]
              : null
    if (!to) return
    event.preventDefault()
    select(to, true)
  }

  function done(changed: boolean) {
    clearPendingKinCode()
    setCode(null)
    if (changed) {
      friends.reload()
      requests.reload()
    }
  }

  return (
    <div className="kin-stack">
      {code ? <KinAcceptCard key={code} code={code} onDone={done} /> : null}
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => sheet.open(<InviteSheet />, { label: t('kin.invite.open') })}
      >
        <Icon name="share" />
        {t('kin.invite.open')}
      </button>
      <div className="kin-qr-links">
        <Link to={paths.kinQr} className="btn btn-ghost">
          <Icon name="qr" />
          {t('kin.qr.title')}
        </Link>
        <Link to={paths.kinScan} className="btn btn-ghost">
          <Icon name="camera" />
          {t('kin.scan.open')}
        </Link>
      </div>
      <div
        className="kin-tabs"
        role="tablist"
        aria-label={t('kin.tabs.label')}
        onKeyDown={onKeyDown}
      >
        {TABS.map((name) => (
          <button
            key={name}
            ref={(element) => {
              if (element) tabRefs.current.set(name, element)
              else tabRefs.current.delete(name)
            }}
            type="button"
            role="tab"
            id={`kin-tab-${name}`}
            className="kin-tabs__tab"
            aria-selected={tab === name}
            aria-controls={`kin-panel-${name}`}
            tabIndex={tab === name ? 0 : -1}
            onClick={() => select(name)}
          >
            {t(`kin.tabs.${name}`)}
            {name === 'requests' && waiting > 0 ? (
              <span className="kin-tabs__count">{waiting}</span>
            ) : null}
          </button>
        ))}
      </div>
      <div
        className="kin-stack"
        role="tabpanel"
        id={`kin-panel-${tab}`}
        aria-labelledby={`kin-tab-${tab}`}
      >
        {tab === 'friends' ? (
          <KinList state={friends.state} reload={friends.reload} />
        ) : tab === 'requests' ? (
          <KinRequestsPanel
            state={requests.state}
            reload={requests.reload}
            onFriendsChanged={friends.reload}
          />
        ) : (
          <KinFindPanel onCode={setCode} />
        )}
      </div>
    </div>
  )
}
