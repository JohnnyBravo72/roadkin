import { useRegisterSW } from 'virtual:pwa-register/react'
import { UpdatePrompt } from './UpdatePrompt'

/**
 * Registers the service worker (production builds only) and shows the update prompt when a new
 * version has been downloaded. "Reload" activates it and reloads; "Later" hides the prompt until
 * the next visit.
 */
export function PwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  return (
    <UpdatePrompt
      open={needRefresh}
      onReload={() => void updateServiceWorker(true)}
      onLater={() => setNeedRefresh(false)}
    />
  )
}
