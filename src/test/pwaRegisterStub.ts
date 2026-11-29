import { useState } from 'react'

/**
 * Unit-test stand-in for vite-plugin-pwa's `virtual:pwa-register/react` (aliased in
 * vite.config.ts). Unit tests have no service worker; e2e tests use the real one.
 */
export function useRegisterSW() {
  const needRefresh = useState(false)
  const offlineReady = useState(false)
  return { needRefresh, offlineReady, updateServiceWorker: async () => {} }
}
