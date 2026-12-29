import { inNativeApp, WEB_ROOT } from './nativeApp'

/**
 * The app's root address (…/roadkin/), which answers HTTP 200 on GitHub Pages. The Android app has
 * no address others could open, so its links are the web app's.
 */
export function appRoot(): string {
  return inNativeApp() ? WEB_ROOT : new URL(import.meta.env.BASE_URL, window.location.origin).href
}
