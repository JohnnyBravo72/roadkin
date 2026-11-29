import { useCallback, useEffect, useRef } from 'react'
import { Outlet, useLocation, useMatches } from 'react-router'
import { getNavDirection } from '../../app/navDirection'
import type { RouteHandle } from '../../app/routeHandle'
import { prefersReducedMotion } from '../../lib/motion'
import { SheetProvider } from '../sheet/SheetProvider'
import { SosButton } from '../sos/SosButton'
import { ToastProvider } from '../toast/ToastProvider'
import { ScreenFrame } from './ScreenFrame'
import { TabBar } from './TabBar'
import './AppShell.css'

/**
 * The phone-shaped app shell (prototype .phone): one scrolling screen at a time, the floating
 * tab bar with the SOS button docked beside it, and the shared toast and bottom sheet.
 */
export function AppShell() {
  const { pathname } = useLocation()
  const matches = useMatches()
  const chrome = !matches.some((m) => (m.handle as RouteHandle | undefined)?.chrome === false)
  const screenRef = useRef<HTMLDivElement>(null)

  const scrollToTop = useCallback(() => {
    screenRef.current?.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [])

  // When a navigation removed the focused control with the old screen (Back, a link on the
  // screen, Continue), move focus to the new screen's heading so keyboard and screen-reader
  // users keep their place. Tab bar links stay focused: they are still there.
  const lastPath = useRef(pathname)
  useEffect(() => {
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    if (getNavDirection() === 'none') return
    const active = document.activeElement
    if (active && active !== document.body) return
    const heading = screenRef.current?.querySelector('h1')
    if (!heading) return
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1
    heading.focus({ preventScroll: true })
  }, [pathname])

  return (
    <div className={chrome ? 'app-shell' : 'app-shell app-shell--bare'}>
      <ToastProvider>
        <SheetProvider>
          <main className="shell-main">
            {/* Keyed by path: each screen mounts fresh (top of page, slide-in animation). */}
            <ScreenFrame key={pathname} ref={screenRef}>
              <Outlet />
            </ScreenFrame>
          </main>
          <div className="tabfade" aria-hidden="true" />
          <TabBar hidden={!chrome} onReselect={scrollToTop} />
          <SosButton hidden={!chrome} />
        </SheetProvider>
      </ToastProvider>
    </div>
  )
}
