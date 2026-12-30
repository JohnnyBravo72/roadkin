import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { Outlet, useLocation, useMatches } from 'react-router'
import { getNavDirection } from '../../app/navDirection'
import type { RouteHandle } from '../../app/routeHandle'
import { prefersReducedMotion } from '../../lib/motion'
import { inNativeApp } from '../../lib/nativeApp'
import { AppUpdateNotice } from '../../pwa/AppUpdateNotice'
import { OfflineNotice } from '../../pwa/OfflineNotice'
import { PwaUpdatePrompt } from '../../pwa/PwaUpdatePrompt'
import { useOnline } from '../../pwa/useOnline'
import { AuthProvider } from '../../features/auth/AuthProvider'
import { KeepContacts } from '../../features/contacts/KeepContacts'
import { AgeQuestion } from '../../features/kin/AgeQuestion'
import { AskOnce } from '../../features/kin/AskOnce'
import { PendingKinRedirect } from '../../features/kin/PendingKinRedirect'
import { useAskOnce } from '../../features/kin/useAskOnce'
import { RiderLiveProvider } from '../../features/live/RiderLiveProvider'
import { PushWatcher } from '../../features/push/PushWatcher'
import { PendingRideRedirect } from '../../features/rideOut/PendingRideRedirect'
import { RecordingProvider } from '../../features/recording/RecordingProvider'
import { RideNewsWatcher } from '../../features/rideOut/RideNewsWatcher'
import { RidingProvider } from '../../features/riding/RidingProvider'
import { SheetProvider } from '../sheet/SheetProvider'
import { SosButton } from '../sos/SosButton'
import { ToastProvider } from '../toast/ToastProvider'
import { ScreenFrame } from './ScreenFrame'
import { TabBar } from './TabBar'
import { useTabSwipe } from './useTabSwipe'
import './AppShell.css'

/**
 * The phone-shaped app shell (prototype .phone): the SOS pill level with every screen's first
 * row, one scrolling screen at a time, the floating tab bar, the shared toast and bottom sheet,
 * the offline bar and the "new version" prompt. Before the rider is in the app (intro, Sign in:
 * routes with `chrome: false`) there is no tab bar and no SOS pill.
 */
export function AppShell() {
  const { pathname } = useLocation()
  const matches = useMatches()
  const chrome = !matches.some((m) => (m.handle as RouteHandle | undefined)?.chrome === false)
  const tabs =
    chrome && !matches.some((m) => (m.handle as RouteHandle | undefined)?.tabBar === false)
  const online = useOnline()
  const screenRef = useRef<HTMLDivElement>(null)

  const scrollToTop = useCallback(() => {
    screenRef.current?.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [])

  // Whether the current screen is scrolled away from the top: then a night strip shows behind
  // the SOS pill. Kept per screen, so a new screen (which starts at the top) never inherits it.
  const [scroll, setScroll] = useState({ path: pathname, scrolled: false })
  const scrolled = scroll.path === pathname && scroll.scrolled
  const onScrolled = useCallback(
    (value: boolean) => {
      setScroll((s) =>
        s.path === pathname && s.scrolled === value ? s : { path: pathname, scrolled: value },
      )
    },
    [pathname],
  )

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

  const classes = [
    'app-shell',
    !chrome && 'app-shell--bare',
    chrome && !tabs && 'app-shell--no-tabs',
    !online && 'is-offline',
  ]

  return (
    <div className={classes.filter(Boolean).join(' ')}>
      {/* Outside the sheet's inert area: stays visible and announced above an open sheet. */}
      <OfflineNotice offline={!online} />
      <AuthProvider>
        <RiderLiveProvider>
          <RecordingProvider>
            <RidingProvider>
              <ToastProvider>
                <SheetProvider>
                  <ShellBody
                    chrome={chrome}
                    tabs={tabs}
                    scrolled={scrolled}
                    screenKey={pathname}
                    screenRef={screenRef}
                    onScrolled={onScrolled}
                    onReselect={scrollToTop}
                  />
                </SheetProvider>
                {/* Beside the sheet, so it can lie above an open one. */}
                <AgeQuestion />
              </ToastProvider>
            </RidingProvider>
          </RecordingProvider>
        </RiderLiveProvider>
      </AuthProvider>
    </div>
  )
}

interface ShellBodyProps {
  chrome: boolean
  /** The tab bar shows (not on a screen with its own bar at the bottom). */
  tabs: boolean
  scrolled: boolean
  screenKey: string
  screenRef: RefObject<HTMLDivElement | null>
  onScrolled: (scrolled: boolean) => void
  onReselect: () => void
}

/**
 * Everything inside the providers. Ask once (D13) covers the screen and the tab bar, which
 * slides away and, like the screen, can't be reached meanwhile; the SOS pill stays.
 */
function ShellBody({
  chrome,
  tabs,
  scrolled,
  screenKey,
  screenRef,
  onScrolled,
  onReselect,
}: ShellBodyProps) {
  const askOnce = useAskOnce(chrome)
  const covered = askOnce.profile !== null
  // A sideways swipe on a main tab moves to the tab beside it (F9, D84).
  const mainRef = useRef<HTMLElement>(null)
  useTabSwipe(mainRef, tabs && !covered)

  return (
    <>
      <PendingKinRedirect />
      <PendingRideRedirect />
      <RideNewsWatcher />
      <PushWatcher />
      <KeepContacts />
      {/* First in the tab order on every app screen; drawn over the screen's first row. */}
      {chrome && <SosButton />}
      <div className={scrolled ? 'top-scrim is-on' : 'top-scrim'} aria-hidden="true" />
      <main ref={mainRef} className="shell-main" inert={covered}>
        {/* Keyed by path: each screen mounts fresh (top of page, slide-in animation). */}
        <ScreenFrame key={screenKey} ref={screenRef} onScrolled={onScrolled}>
          <Outlet />
        </ScreenFrame>
      </main>
      <div className="tabfade" aria-hidden="true" />
      <TabBar hidden={!tabs || covered} onReselect={onReselect} />
      {askOnce.profile && <AskOnce profile={askOnce.profile} onDone={askOnce.done} />}
      {inNativeApp() ? <AppUpdateNotice /> : <PwaUpdatePrompt />}
    </>
  )
}
