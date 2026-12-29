import { useState } from 'react'

/**
 * Stand-in for vite-plugin-pwa's `virtual:pwa-register/react` (aliased in vite.config.ts), for
 * unit tests and the Android app. Neither has a service worker, so the options (onRegisteredSW…) are
 * never called; watchForUpdates.test.ts covers the update checks. e2e tests use the real one.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function useRegisterSW(_options?: unknown) {
  const needRefresh = useState(false)
  const offlineReady = useState(false)
  return { needRefresh, offlineReady, updateServiceWorker: async () => {} }
}
