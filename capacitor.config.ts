import type { CapacitorConfig } from '@capacitor/cli'

/**
 * The Android app (docs/NATIVE_APP_PLAN.md, N1): the same web build inside a WebView. The id isn't
 * final: test builds add ".test", and nothing is in any store yet.
 */
const config: CapacitorConfig = {
  appId: 'lv.roadkin.app',
  appName: 'RoadKin',
  webDir: 'dist-android',
  // Only the recorder is being tested for now, so the app opens on its test page.
  server: { appStartPath: '/settings/about/recording-test' },
}

export default config
