import type { ParseKeys } from 'i18next'
import type { MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, useLocation } from 'react-router'
import { paths } from '../../app/paths'
import { useRideIcon } from '../../features/garage/mainBike'
import { Icon } from '../icons/Icon'
import type { IconName } from '../icons/iconNames'
import './TabBar.css'

interface Tab {
  to: string
  label: ParseKeys
  icon: IconName
  /** The raised orange Ride button in the middle. */
  center?: boolean
}

const TABS: Tab[] = [
  { to: paths.home, label: 'nav.home', icon: 'home' },
  { to: paths.quest, label: 'nav.quest', icon: 'flag' },
  // Shows the main bike's type (D41, useRideIcon); its name stays Ride.
  { to: paths.ride, label: 'nav.ride', icon: 'bike-other', center: true },
  { to: paths.map, label: 'nav.map', icon: 'pin' },
  { to: paths.pitstop, label: 'nav.pitstop', icon: 'trophy' },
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
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const rideIcon = useRideIcon()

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
      aria-label={t('nav.label')}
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
              <Icon name={rideIcon} />
            </span>
          ) : (
            <Icon name={tab.icon} />
          )}
          <span className="tab__label">{t(tab.label)}</span>
        </NavLink>
      ))}
    </nav>
  )
}
