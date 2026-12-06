import { useRegisterSW } from 'virtual:pwa-register/react'
import { UpdatePrompt } from './UpdatePrompt'
import { watchForUpdates } from './watchForUpdates'

/**
 * Registers the service worker (production builds only), looks for a new version whenever the
 * app comes to the front and every hour (watchForUpdates.ts), and shows the update prompt once
 * one has downloaded. "Reload" activates it and reloads; "Later" hides the prompt until the next
 * visit.
 */
export function PwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW: (_url, registration) => {
      if (registration) watchForUpdates(registration)
    },
  })

  return (
    <UpdatePrompt
      open={needRefresh}
      onReload={() => void updateServiceWorker(true)}
      onLater={() => setNeedRefresh(false)}
    />
  )
}
