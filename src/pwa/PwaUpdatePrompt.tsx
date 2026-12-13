import { useRegisterSW } from 'virtual:pwa-register/react'
import { UpdatePrompt } from './UpdatePrompt'
import { useUpdatePromptHeld } from './updateHold'
import { watchForUpdates } from './watchForUpdates'

/**
 * Registers the service worker (production builds only), looks for a new version whenever the
 * app comes to the front and every hour (watchForUpdates.ts), and shows the update prompt once
 * one has downloaded, unless a ride holds it back (updateHold.ts): then it shows once the ride
 * is over. "Reload" activates it and reloads; "Later" hides the prompt until the next visit.
 */
export function PwaUpdatePrompt() {
  const held = useUpdatePromptHeld()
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
      open={needRefresh && !held}
      onReload={() => void updateServiceWorker(true)}
      onLater={() => setNeedRefresh(false)}
    />
  )
}
