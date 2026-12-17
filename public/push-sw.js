/**
 * Push in the service worker (RK-206). Workbox's generated worker loads this file (importScripts in
 * src/pwa/pwaOptions.ts). Every push shows a notification: iPhones stop sending to an app that gets
 * one and shows nothing. The message comes from supabase/functions/notify (text.ts).
 */
self.addEventListener('push', (event) => {
  let message = {}
  try {
    message = event.data.json()
  } catch {
    // Not ours, or empty: still shown, as below.
  }
  event.waitUntil(
    self.registration.showNotification('RoadKin', {
      body: typeof message.body === 'string' ? message.body : '',
      tag: typeof message.tag === 'string' ? message.tag : undefined,
      icon: 'pwa-192x192.png',
      data: { path: typeof message.path === 'string' ? message.path : 'inbox' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const scope = self.registration.scope
  const url = new URL(event.notification.data?.path ?? 'inbox', scope)
  // Only ever a screen of the app.
  const target = url.href.startsWith(scope) ? url.href : scope

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find((client) => client.url.startsWith(scope))
      if (!open) return self.clients.openWindow(target)
      // The app goes there itself: loading the address anew could end a recording or an SOS.
      open.postMessage({ type: 'roadkin:open', path: target.slice(scope.length) })
      return open.focus()
    })(),
  )
})
