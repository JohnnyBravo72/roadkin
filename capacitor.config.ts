import type { CapacitorConfig } from '@capacitor/cli'

/**
 * The Android app (docs/NATIVE_APP_PLAN.md, N1): the same web build inside a WebView. The id isn't
 * final: test builds add ".test", and nothing is in any store yet.
 */
const config: CapacitorConfig = {
  appId: 'lv.roadkin.app',
  appName: 'RoadKin',
  webDir: 'dist-android',
  // Also in test builds nothing the page and the app tell each other reaches the phone's log: it
  // holds positions.
  loggingBehavior: 'none',
  // Light clock and icons over our dark screens, whatever theme the phone has.
  plugins: { SystemBars: { style: 'DARK' } },
}

export default config
