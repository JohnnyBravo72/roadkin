/**
 * Route metadata read by the shell. `chrome: false` marks the screens before the rider is in the
 * app (intro, Sign in): no tab bar and no SOS pill. Sign in offers "Emergency? Call 112" instead.
 * `tabBar: false`: a screen with its own bar at the bottom (one chat's message field) or that
 * needs the whole height (the check-in camera); the SOS pill stays.
 */
export interface RouteHandle {
  chrome?: boolean
  tabBar?: boolean
}
