import { useRef, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { paths, type GroupsTab } from '../app/paths'
import { BackButton } from '../components/BackButton'
import { Icon } from '../components/icons/Icon'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import {
  FindGroupsPanel,
  GroupsLoading,
  InvitesPanel,
  MyGroupsPanel,
} from '../features/groups/GroupsPanels'
import { useGroupsOpen, useMyGroups } from '../features/groups/useGroups'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import './KinScreen.css'
import '../features/groups/Groups.css'

const TABS: readonly GroupsTab[] = ['mine', 'invites', 'find']

function tabFrom(value: string | null): GroupsTab {
  return TABS.find((tab) => tab === value) ?? 'mine'
}

/**
 * Home › Groups (M7 task 7, RK-204, RK-224; DESIGN.md): Create a group, then My groups,
 * Invitations (with the count waiting) and Find, like Friends. The section is in the address
 * (?tab=), so Home's badge can open Invitations and Back leaves the screen. Until the beta, only
 * riders on the tester list who said they are 16 or older (D55, D77).
 */
export function GroupsScreen() {
  const { t } = useTranslation()
  useDocumentTitle(t('groups.title'))
  const { status } = useAuth()
  const open = useGroupsOpen(status === 'signedIn')

  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={paths.home} />
      </div>
      <header className="kin-head">
        <h1 className="h-l">{t('groups.title')}</h1>
        <p className="kin-head__intro">{t('groups.intro')}</p>
      </header>
      {status === 'signedOut' ? (
        <SignInFirst text={t('groups.signInFirst')} />
      ) : status !== 'signedIn' || open === null ? (
        status === 'signedIn' ? (
          <GroupsLoading />
        ) : null
      ) : open ? (
        <GroupsManager />
      ) : (
        <p className="screen-note">{t('groups.notYet')}</p>
      )}
    </div>
  )
}

function GroupsManager() {
  const { t } = useTranslation()
  const [search, setSearch] = useSearchParams()
  const tab = tabFrom(search.get('tab'))
  const tabRefs = useRef(new Map<GroupsTab, HTMLButtonElement>())
  const mine = useMyGroups()
  const waiting =
    mine.state.status === 'ready'
      ? mine.state.value.filter((group) => group.myStatus === 'invited').length
      : 0

  function select(next: GroupsTab, focus = false) {
    setSearch(next === 'mine' ? {} : { tab: next }, { replace: true })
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

  return (
    <div className="kin-stack">
      <Link to={paths.groupNew} className="btn btn-ghost group-create">
        <Icon name="plus" />
        {t('groups.create')}
      </Link>
      <div
        className="kin-tabs"
        role="tablist"
        aria-label={t('groups.tabs.label')}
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
            id={`groups-tab-${name}`}
            className="kin-tabs__tab"
            aria-selected={tab === name}
            aria-controls={`groups-panel-${name}`}
            tabIndex={tab === name ? 0 : -1}
            onClick={() => select(name)}
          >
            {t(`groups.tabs.${name}`)}
            {name === 'invites' && waiting > 0 ? (
              <span className="kin-tabs__count">{waiting}</span>
            ) : null}
          </button>
        ))}
      </div>
      <div
        className="kin-stack"
        role="tabpanel"
        id={`groups-panel-${tab}`}
        aria-labelledby={`groups-tab-${tab}`}
      >
        {tab === 'mine' ? (
          <MyGroupsPanel state={mine.state} reload={mine.reload} onFind={() => select('find')} />
        ) : tab === 'invites' ? (
          <InvitesPanel state={mine.state} reload={mine.reload} />
        ) : (
          <FindGroupsPanel onChanged={mine.reload} />
        )}
      </div>
    </div>
  )
}
