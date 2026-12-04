import { createBrowserRouter, Navigate, type RouteObject } from 'react-router'
import { AppShell } from '../components/shell/AppShell'
import { takeAuthRedirectError } from '../features/auth/authRedirect'
import { StartGate } from '../features/auth/StartGate'
import { takeKinLinkFromAddress } from '../features/kin/pendingKin'
import { AdventureScreen } from '../screens/AdventureScreen'
import { DeleteAccountScreen } from '../screens/DeleteAccountScreen'
import { GarageScreen } from '../screens/GarageScreen'
import { HomeScreen } from '../screens/HomeScreen'
import { IntroScreen } from '../screens/IntroScreen'
import { KinScreen } from '../screens/KinScreen'
import { MapScreen } from '../screens/MapScreen'
import { ProfileScreen } from '../screens/ProfileScreen'
import { QuestScreen } from '../screens/QuestScreen'
import { RideOutScreen } from '../screens/RideOutScreen'
import { SignInScreen } from '../screens/SignInScreen'
import StyleCheck from '../screens/StyleCheck'
import { WeatherScreen } from '../screens/WeatherScreen'
import { trackNavDirection, type NavDirectionState } from './navDirection'
import { paths } from './paths'
import type { RouteHandle } from './routeHandle'

export const routes: RouteObject[] = [
  // Design reference from M0 task 2, outside the shell. Remove once real screens exist.
  { path: paths.styleCheck, element: <StyleCheck /> },
  {
    element: <AppShell />,
    children: [
      {
        // The start screen. Someone neither signed in nor a guest yet sees the intro on first
        // launch, then Sign in.
        index: true,
        element: (
          <StartGate>
            <HomeScreen />
          </StartGate>
        ),
      },
      { path: paths.quest, element: <QuestScreen /> },
      { path: paths.rideOut, element: <RideOutScreen /> },
      { path: paths.map, element: <MapScreen /> },
      { path: paths.adventure, element: <AdventureScreen /> },
      { path: paths.weather, element: <WeatherScreen /> },
      { path: paths.garage, element: <GarageScreen /> },
      { path: paths.profile, element: <ProfileScreen /> },
      { path: paths.deleteAccount, element: <DeleteAccountScreen /> },
      { path: paths.kin, element: <KinScreen /> },
      {
        path: paths.intro,
        element: <IntroScreen />,
        handle: { chrome: false } satisfies RouteHandle,
      },
      {
        path: paths.signIn,
        element: <SignInScreen />,
        handle: { chrome: false } satisfies RouteHandle,
      },
      // Unknown addresses go Home, like the prototype (no slide: it's where the app starts).
      {
        path: '*',
        element: (
          <Navigate
            to={paths.home}
            replace
            state={{ navDirection: 'none' } satisfies NavDirectionState}
          />
        ),
      },
    ],
  },
]

export function createAppRouter() {
  // A Kin invite link (/#kin=<code>) is kept for later and leaves the address.
  takeKinLinkFromAddress()
  // Supabase's report of a failed Google return becomes Sign in before anything reads it.
  takeAuthRedirectError()
  // BASE_URL is '/' locally and the repository path on GitHub Pages (set in M0 task 6).
  const router = createBrowserRouter(routes, { basename: import.meta.env.BASE_URL })
  trackNavDirection(router)
  return router
}
