import type { MouseEvent } from 'react'
import { NavLink, useLocation } from 'react-router'
import { paths } from '../../app/paths'
import { strings } from '../../i18n/strings'
import { Icon } from '../icons/Icon'
import type { IconName } from '../icons/iconNames'
import './TabBar.css'

interface Tab {
  to: string
  label: string
  icon: IconName
  /** The raised orange Ride out button in the middle. */
  center?: boolean
}

const TABS: Tab[] = [
  { to: paths.home, label: strings.nav.home, icon: 'home' },
  { to: paths.quest, label: strings.nav.quest, icon: 'flag' },
  { to: paths.rideOut, label: strings.nav.rideOut, icon: 'moto', center: true },
  { to: paths.map, label: strings.nav.map, icon: 'pin' },
  { to: paths.adventure, label: strings.nav.adventure, icon: 'compass' },
]

/** '/quest/' and '/quest' are the same screen. */
function normalise(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/'
}

function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}

interface TabBarProps {
  /** Slides the bar away and makes it unreachable (Sign in). */
  hidden: boolean
  /** The tab of the current screen was tapped again. */
  onReselect: () => void
}

export function TabBar({ hidden, onReselect }: TabBarProps) {
  const { pathname } = useLocation()

  function onTabClick(event: MouseEvent<HTMLAnchorElement>, to: string) {
    // Already on this screen: no new history entry, just scroll back to the top.
    if (isPlainClick(event) && normalise(pathname) === to) {
      event.preventDefault()
      onReselect()
    }
  }

  return (
    <nav
      className={hidden ? 'tabbar is-hidden' : 'tabbar'}
      aria-label={strings.nav.label}
      inert={hidden}
    >
      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.to === paths.home}
          className={tab.center ? 'tab tab--center' : 'tab'}
          onClick={(event) => onTabClick(event, tab.to)}
        >
          {tab.center ? (
            <span className="tab__bub">
              <Icon name={tab.icon} />
            </span>
          ) : (
            <Icon name={tab.icon} />
          )}
          <span className="tab__label">{tab.label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
