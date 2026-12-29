import { expect, test, type Page } from '@playwright/test'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import { openSosByHolding, sosButton } from './helpers'

/**
 * Runs against the GitHub Pages build (`npm run build:pages` + `npm run preview:pages`, project
 * "pwa"), served under /roadkin/ exactly like https://johnnybravo72.github.io/roadkin/.
 * The service worker and offline shell don't exist on the dev server.
 * URLs here are relative ('quest', './') so they stay under the base path.
 */

const BASE = '/roadkin/'
const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const offlineBar = (page: Page) => page.locator('.offline-bar')

/** Resolves once the service worker is active, i.e. installed with its precache complete. */
async function serviceWorkerReady(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
}

/** "512x512" from a PNG's header. */
function pngSize(png: Buffer): string {
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`
}

test.describe('installable PWA under /roadkin/ (GitHub Pages build, 390×844)', () => {
  test('lives entirely under /roadkin/: router, manifest, service worker and deep links', async ({
    page,
    request,
  }) => {
    await page.goto('./')
    await expect(heading(page)).toHaveText('Home')
    expect(new URL(page.url()).pathname).toBe(BASE)

    // Router: links carry the base path, and deep links open the right screen.
    const tabs = page.getByRole('navigation', { name: 'Main' })
    await expect(tabs.getByRole('link', { name: 'Quest' })).toHaveAttribute('href', `${BASE}quest`)
    await tabs.getByRole('link', { name: 'Quest' }).click()
    await expect(page).toHaveURL(new RegExp(`${BASE}quest$`))
    await page.goto('settings/privacy')
    await expect(heading(page)).toHaveText('Privacy')

    // Manifest and service worker are scoped to the base path.
    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href')
    expect(manifestHref).toBe(`${BASE}manifest.webmanifest`)
    const manifest = await (await request.get(manifestHref!)).json()
    expect(manifest).toMatchObject({ start_url: BASE, scope: BASE })
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
    expect(new URL(scope).pathname).toBe(BASE)

    // GitHub Pages serves 404.html for unknown paths: it must be the app itself.
    const index = await (await request.get(`${BASE}index.html`)).text()
    const notFound = await request.get(`${BASE}404.html`)
    expect(notFound.status()).toBe(200)
    expect(await notFound.text()).toBe(index)
  })

  test("a ride-out link (the root with ?ride=<id>) opens the ride's page under /roadkin/", async ({
    page,
  }) => {
    const id = '0f8e2c4a-6b1d-4e3f-9a7c-5d2b8e1f4a6c'
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': '*',
    }
    await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/public_ride_out`, (route) =>
      route.request().method() === 'OPTIONS'
        ? route.fulfill({ status: 204, headers: cors })
        : route.fulfill({
            status: 200,
            headers: cors,
            contentType: 'application/json',
            body: JSON.stringify([
              {
                id,
                leader_first_name: null,
                destination_name: 'Kolka',
                departs_at: new Date(Date.now() + 86_400_000).toISOString(),
                pace: 'steady',
                max_riders: 6,
                rider_count: 2,
                learners_welcome: false,
                note: null,
                area_lat: 57.75,
                area_lng: 22.59,
                kind: 'short',
                returns_at: null,
              },
            ]),
          }),
    )
    await page.goto(`./?ride=${id}`)
    await expect(page).toHaveURL(new RegExp(`${BASE}ride/${id}$`))
    await expect(heading(page)).toHaveText('Kolka')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
  })

  test('a push shows a notification, and a tap opens its screen without a reload', async ({
    page,
    context,
  }) => {
    const devtools = await context.newCDPSession(page)
    const registrationId = new Promise<string>((resolve) => {
      devtools.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
        const ours = registrations.find((one) => one.scopeURL.endsWith(BASE) && !one.isDeleted)
        if (ours) resolve(ours.registrationId)
      })
    })
    await devtools.send('ServiceWorker.enable')
    await page.goto('./')
    await serviceWorkerReady(page)

    // A browser without a screen shows no notifications: note what the worker asks it to show.
    const [worker] = context.serviceWorkers()
    await worker.evaluate(() => {
      const scope = self as unknown as {
        shown: object[]
        registration: { showNotification: (title: string, options: object) => Promise<void> }
      }
      scope.shown = []
      scope.registration.showNotification = async (title, options) => {
        scope.shown.push({ title, ...options })
      }
    })
    await devtools.send('ServiceWorker.deliverPushMessage', {
      origin: new URL(page.url()).origin,
      registrationId: await registrationId,
      data: JSON.stringify({ body: 'Plan changed: Talsi', path: 'inbox', tag: 'plan' }),
    })
    await expect
      .poll(() => worker.evaluate(() => (self as unknown as { shown: object[] }).shown))
      .toEqual([
        {
          title: 'RoadKin',
          body: 'Plan changed: Talsi',
          tag: 'plan',
          icon: 'pwa-192x192.png',
          data: { path: 'inbox' },
        },
      ])

    // A tap: the worker tells the open app where to go (it can't be tapped from here).
    await page.evaluate(() => Object.assign(window, { sameVisit: true }))
    await worker.evaluate(async () => {
      const scope = self as unknown as {
        clients: {
          matchAll: (options: object) => Promise<{ postMessage: (message: object) => void }[]>
        }
      }
      const [app] = await scope.clients.matchAll({ type: 'window', includeUncontrolled: true })
      app.postMessage({ type: 'roadkin:open', path: 'inbox' })
    })
    await expect(page).toHaveURL(new RegExp(`${BASE}inbox$`))
    expect(await page.evaluate(() => 'sameVisit' in window)).toBe(true)
  })

  test('looks for a new version when the app comes back to the front (one-tap updates)', async ({
    page,
  }) => {
    // Count the app's update checks: the browser makes its own only when the app starts.
    await page.addInitScript(() => {
      const w = window as unknown as { updateChecks: number }
      w.updateChecks = 0
      const update = ServiceWorkerRegistration.prototype.update
      ServiceWorkerRegistration.prototype.update = function (this: ServiceWorkerRegistration) {
        w.updateChecks += 1
        return update.call(this)
      }
    })
    const checks = () =>
      page.evaluate(() => (window as unknown as { updateChecks: number }).updateChecks)
    await page.goto('./')
    await serviceWorkerReady(page)
    await expect(heading(page)).toHaveText('Home')
    expect(await checks()).toBe(0)

    // Back from the background (the page is visible again): one check.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect.poll(checks).toBe(1)

    // Back again within a minute: no second check.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    expect(await checks()).toBe(1)
  })

  test('serves the manifest, icons, theme colour and favicon', async ({ page, request }) => {
    await page.goto('./')
    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href')
    const manifestUrl = new URL(manifestHref!, page.url())
    const manifest = await (await request.get(manifestUrl.href)).json()

    expect(manifest).toMatchObject({
      name: 'RoadKin',
      short_name: 'RoadKin',
      background_color: '#0F0D0C',
      theme_color: '#0F0D0C',
      display: 'standalone',
      orientation: 'portrait',
    })
    const icons: Array<{ src: string; sizes: string; type: string; purpose?: string }> =
      manifest.icons
    expect(icons.some((icon) => icon.sizes === '192x192' && !icon.purpose)).toBe(true)
    expect(icons.some((icon) => icon.sizes === '512x512' && !icon.purpose)).toBe(true)
    expect(icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable')).toBe(true)
    for (const icon of icons) {
      const url = new URL(icon.src, manifestUrl)
      expect(url.pathname.startsWith(BASE), icon.src).toBe(true)
      const response = await request.get(url.href)
      expect(response.status(), icon.src).toBe(200)
      expect(response.headers()['content-type']).toContain('image/png')
      expect(pngSize(await response.body()), icon.src).toBe(icon.sizes)
    }

    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0F0D0C')
    const appleHref = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
    expect(appleHref).toBe(`${BASE}apple-touch-icon-180x180.png`)
    const apple = await request.get(new URL(appleHref!, page.url()).href)
    expect(pngSize(await apple.body())).toBe('180x180')
    const faviconHref = await page.locator('link[rel="icon"]').getAttribute('href')
    expect(faviconHref).toBe(`${BASE}favicon.ico`)
    expect((await request.get(new URL(faviconHref!, page.url()).href)).status()).toBe(200)

    // The auth emails show the logo from the site (supabase/templates/check_templates.go).
    const emailLogo = await request.get(`${BASE}email/roadkin-logo.png`)
    expect(emailLogo.status()).toBe(200)
    expect(emailLogo.headers()['content-type']).toContain('image/png')
  })

  test('precaches the app and only the font files its own text uses (EN, LV, RU)', async ({
    page,
    request,
  }) => {
    await page.goto('./')
    await serviceWorkerReady(page)

    const { cacheNames, paths, covers } = await page.evaluate(async () => {
      const covers = await (await caches.open('roadkin-covers')).keys()
      const cacheNames = (await caches.keys()).filter((name) => name !== 'roadkin-covers')
      const paths: string[] = []
      for (const name of cacheNames) {
        for (const request of await (await caches.open(name)).keys()) {
          paths.push(new URL(request.url).pathname)
        }
      }
      return { cacheNames, paths, covers: covers.length }
    })

    // Only Workbox's precache: the service worker caches nothing at runtime (no API or Supabase
    // responses). The app's own copy of Home's bike photo exists only for a signed-in rider (F7),
    // and its store of public covers is empty here: nothing was shown that has one.
    expect(covers).toBe(0)
    expect(cacheNames).toHaveLength(1)
    expect(cacheNames[0]).toMatch(/^workbox-precache/)

    const fonts = paths
      .filter((path) => path.endsWith('.woff2'))
      .map((path) => path.replace(/^.*\//, '').replace(/-wght-normal-.*$/, ''))
      .sort()
    // D70: two fonts, three subsets each, nothing else.
    expect(fonts).toEqual([
      'onest-cyrillic',
      'onest-latin',
      'onest-latin-ext',
      'unbounded-cyrillic',
      'unbounded-latin',
      'unbounded-latin-ext',
    ])
    expect(paths).toEqual(
      expect.arrayContaining([
        `${BASE}index.html`,
        `${BASE}manifest.webmanifest`,
        `${BASE}favicon.ico`,
      ]),
    )
    expect(paths.every((path) => path.startsWith(BASE))).toBe(true)
    expect(paths).not.toContain(`${BASE}404.html`)
    expect(paths.filter((path) => path.startsWith(`${BASE}email/`))).toEqual([])
    expect(paths.some((path) => /\/assets\/index-.*\.js$/.test(path))).toBe(true)
    expect(paths.some((path) => /\/assets\/index-.*\.css$/.test(path))).toBe(true)
    // What reads QR codes is only downloaded once a rider opens the camera: it exists, apart.
    expect(paths.filter((path) => /qrDecoder/.test(path))).toEqual([])
    const main = paths.find((path) => /\/assets\/index-.*\.js$/.test(path))!
    const reader = /qrDecoder-[\w-]+\.js/.exec(await (await request.get(main)).text())
    expect(reader).not.toBeNull()
    expect((await request.get(`${BASE}assets/${reader![0]}`)).status()).toBe(200)
    // The map library (M5.1) too: downloaded only once a map opens.
    expect(paths.filter((path) => /maplibre/.test(path))).toEqual([])
    // The intro's three photos and Pitstop's eight drawings, so a first launch looks right offline too.
    expect(paths.filter((path) => path.endsWith('.webp'))).toHaveLength(3 + 8)
  })

  test('opens offline after the first visit, with a notice in the current language', async ({
    page,
    context,
  }) => {
    await page.goto('./')
    await serviceWorkerReady(page)
    await expect(offlineBar(page)).toBeEmpty()
    const sosOnline = await sosButton(page).boundingBox()

    await context.setOffline(true)
    await page.reload()
    await expect(heading(page)).toHaveText('Home')
    await expect(offlineBar(page)).toHaveText("You're offline")
    // The bar takes the top and pushes the screen down instead of covering it...
    const bar = (await offlineBar(page).boundingBox())!
    expect(bar.y).toBe(0)
    const main = (await page.locator('.shell-main').boundingBox())!
    expect(main.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1)
    // ...and the SOS pill moves down with the first row, clear of the bar.
    const sos = (await sosButton(page).boundingBox())!
    expect(sos.y).toBeGreaterThan(sosOnline!.y)
    expect(sos.y).toBeGreaterThanOrEqual(bar.y + bar.height)
    const row = (await page.locator('.screen .first-row').boundingBox())!
    expect(Math.abs(sos.y + sos.height / 2 - (row.y + row.height / 2))).toBeLessThanOrEqual(0.5)

    // Any address opens offline, and the language switch works without a network.
    await page.goto('settings/language')
    await expect(heading(page)).toHaveText('Units and language')
    await page.getByRole('button', { name: 'LV Latviešu' }).click()
    await expect(offlineBar(page)).toHaveText('Tu esi bezsaistē')
    await expect(heading(page)).toHaveText('Mērvienības un valoda')

    // Back online: the notice goes away.
    await context.setOffline(false)
    await expect(offlineBar(page)).toBeEmpty()
  })

  test('holding SOS opens the sheet with Call 112 offline too', async ({ page, context }) => {
    await page.goto('./')
    await serviceWorkerReady(page)
    await context.setOffline(true)
    await page.reload()

    await openSosByHolding(page)
    const sheet = page.getByRole('dialog', { name: 'SOS' })
    await expect(sheet.getByRole('link', { name: 'Call 112' })).toHaveAttribute('href', 'tel:112')
    // The offline bar stays visible above the open sheet.
    await expect(offlineBar(page)).toBeInViewport()
    await expect(offlineBar(page)).toHaveText("You're offline")
  })
})
