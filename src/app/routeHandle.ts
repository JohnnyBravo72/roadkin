/**
 * Route metadata read by the shell. `chrome: false` marks the screens before the rider is in the
 * app (intro, Sign in): no tab bar and no SOS pill. Sign in offers "Emergency? Call 112" instead.
 */
export interface RouteHandle {
  chrome?: boolean
}
