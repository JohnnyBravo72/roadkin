/**
 * The browser looks for a new service worker by itself only when the app really starts. An
 * installed app mostly comes back from the background instead, so without this it would keep
 * the old version and never offer "Reload" (M3 task 5). Here the app asks for a check when it
 * comes to the front or back online, and every hour while it stays open; the prompt then shows
 * as soon as the new version has downloaded. Nothing here reloads the app.
 */

export const UPDATE_CHECK_EVERY_MS = 60 * 60 * 1000
/** Switching apps back and forth asks at most once a minute. */
export const UPDATE_CHECK_GAP_MS = 60 * 1000

/** What this needs of a ServiceWorkerRegistration (tests pass a fake). */
type Registration = { update(): Promise<unknown>; readonly installing: ServiceWorker | null }

const watched = new WeakSet<Registration>()

/** Starts watching (once per registration) and returns a function that stops it. */
export function watchForUpdates(registration: Registration): () => void {
  if (watched.has(registration)) return () => {}
  watched.add(registration)
  let lastCheck = -Infinity

  const check = () => {
    // Offline the check would only fail; one is already running while a version downloads.
    if (!navigator.onLine || registration.installing) return
    const now = Date.now()
    if (now - lastCheck < UPDATE_CHECK_GAP_MS) return
    lastCheck = now
    // A failed check (a dropped connection, a server error) waits for the next occasion.
    registration.update().catch(() => {})
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') check()
  }

  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', check)
  const timer = window.setInterval(check, UPDATE_CHECK_EVERY_MS)

  return () => {
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('online', check)
    window.clearInterval(timer)
    watched.delete(registration)
  }
}
