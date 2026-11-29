import { expect, test, type Page } from '@playwright/test'

/**
 * Runs against a production build (`vite build` + `vite preview`, project "pwa"):
 * the service worker and offline shell don't exist on the dev server.
 */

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

test.describe('installable PWA (production build, 390×844)', () => {
  test('serves the manifest, icons, theme colour and favicon', async ({ page, request }) => {
    await page.goto('/')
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
      const response = await request.get(new URL(icon.src, manifestUrl).href)
      expect(response.status(), icon.src).toBe(200)
      expect(response.headers()['content-type']).toContain('image/png')
      expect(pngSize(await response.body()), icon.src).toBe(icon.sizes)
    }

    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0F0D0C')
    const appleHref = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
    const apple = await request.get(new URL(appleHref!, page.url()).href)
    expect(pngSize(await apple.body())).toBe('180x180')
    const faviconHref = await page.locator('link[rel="icon"]').getAttribute('href')
    expect((await request.get(new URL(faviconHref!, page.url()).href)).status()).toBe(200)
  })

  test('precaches the app and only the Latin, Latin-ext and Cyrillic fonts it renders', async ({
    page,
  }) => {
    await page.goto('/')
    await serviceWorkerReady(page)

    const { cacheNames, paths } = await page.evaluate(async () => {
      const cacheNames = await caches.keys()
      const paths: string[] = []
      for (const name of cacheNames) {
        for (const request of await (await caches.open(name)).keys()) {
          paths.push(new URL(request.url).pathname)
        }
      }
      return { cacheNames, paths }
    })

    // Only Workbox's precache: nothing is cached at runtime (no API or Supabase responses).
    expect(cacheNames).toHaveLength(1)
    expect(cacheNames[0]).toMatch(/^workbox-precache/)

    const fonts = paths
      .filter((path) => path.endsWith('.woff2'))
      .map((path) => path.replace(/^.*\//, '').replace(/-wght-normal-.*$/, ''))
      .sort()
    expect(fonts).toEqual([
      'big-shoulders-display-latin',
      'big-shoulders-display-latin-ext',
      'instrument-sans-latin',
      'instrument-sans-latin-ext',
      'inter-cyrillic',
      'jetbrains-mono-cyrillic',
      'jetbrains-mono-latin',
      'jetbrains-mono-latin-ext',
      'oswald-cyrillic',
    ])
    expect(paths).toEqual(
      expect.arrayContaining(['/index.html', '/manifest.webmanifest', '/favicon.ico']),
    )
    expect(paths.some((path) => /\/assets\/index-.*\.js$/.test(path))).toBe(true)
    expect(paths.some((path) => /\/assets\/index-.*\.css$/.test(path))).toBe(true)
  })

  test('opens offline after the first visit, with a notice in the current language', async ({
    page,
    context,
  }) => {
    await page.goto('/')
    await serviceWorkerReady(page)
    await expect(offlineBar(page)).toBeEmpty()

    await context.setOffline(true)
    await page.reload()
    await expect(heading(page)).toHaveText('Home')
    await expect(offlineBar(page)).toHaveText("You're offline")
    // The bar pushes the screen down instead of covering it.
    const bar = (await offlineBar(page).boundingBox())!
    const main = (await page.locator('.shell-main').boundingBox())!
    expect(main.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1)

    // Any address opens offline, and the language switch works without a network.
    await page.goto('/garage')
    await expect(heading(page)).toHaveText('Garage')
    await page.getByRole('button', { name: 'LV Latviešu' }).click()
    await expect(offlineBar(page)).toHaveText('Tu esi bezsaistē')
    await expect(heading(page)).toHaveText('Garāža')

    // Back online: the notice goes away.
    await context.setOffline(false)
    await expect(offlineBar(page)).toBeEmpty()
  })

  test('the SOS sheet and Call 112 still open offline', async ({ page, context }) => {
    await page.goto('/')
    await serviceWorkerReady(page)
    await context.setOffline(true)
    await page.reload()

    await page.getByRole('button', { name: 'SOS, get help' }).click()
    const sheet = page.getByRole('dialog', { name: 'SOS' })
    await expect(sheet.getByRole('link', { name: 'Call 112' })).toHaveAttribute('href', 'tel:112')
    // The offline bar stays visible above the open sheet.
    await expect(offlineBar(page)).toBeInViewport()
    await expect(offlineBar(page)).toHaveText("You're offline")
  })
})
