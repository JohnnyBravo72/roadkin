import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { collectErrors, expectNoHorizontalOverflow, expectTouchTargets } from './helpers'

// The map point picker (M5.1) on the style check page. OpenFreeMap is never reached: its style
// and tiles are answered here, so the test doesn't depend on its servers. The style below
// carries OpenFreeMap's own wording, which the app must replace.
const STYLE = {
  version: 8,
  sources: {
    openmaptiles: {
      type: 'vector',
      tiles: ['https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf'],
      maxzoom: 14,
      attribution:
        '<a href="https://openfreemap.org">OpenFreeMap</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': 'rgb(230, 228, 224)' } },
    { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water' },
  ],
}

// Riga, Brīvības piemineklis: a made-up phone position.
const PHONE = { latitude: 56.9515, longitude: 24.1133 }

async function fakeOpenFreeMap(context: BrowserContext, { styleFails = false } = {}) {
  await context.route('https://tiles.openfreemap.org/**', (route) => {
    const url = route.request().url()
    if (url.includes('/styles/')) {
      if (styleFails) return route.abort('internetdisconnected')
      return route.fulfill({ json: STYLE })
    }
    // An empty tile: nothing to draw.
    return route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: '' })
  })
}

const picker = (page: Page) => page.locator('.map-picker')
const useButton = (page: Page) => page.getByRole('button', { name: 'Use this point' })
const hint = (page: Page) =>
  page.getByText('This pin is close to where you are now.', { exact: false })

async function openMap(page: Page) {
  await page.getByRole('button', { name: 'Open the map' }).click()
  await expect(picker(page).locator('canvas.maplibregl-canvas')).toBeVisible()
  // "Loading the map…" goes once the first picture is drawn (slower in the dev server).
  await expect(picker(page).getByRole('status')).toHaveCount(0, { timeout: 20_000 })
}

/** The whole map on screen (the style check page is long), then where it is. */
async function mapBox(page: Page) {
  const frame = picker(page).locator('.map-picker__frame')
  await frame.scrollIntoViewIfNeeded()
  return (await frame.boundingBox())!
}

/** Taps the map at a point given as a fraction of its width and height. */
async function tapMap(page: Page, fx: number, fy: number) {
  const box = await mapBox(page)
  await page.touchscreen.tap(box.x + box.width * fx, box.y + box.height * fy)
}

test('downloads the map only when it opens, credits OpenStreetMap and drops a pin', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  const addresses: string[] = []
  page.on('request', (request) => addresses.push(request.url()))
  await fakeOpenFreeMap(context)

  await page.goto('/style-check')
  await page.waitForLoadState('networkidle')
  expect(addresses.filter((a) => /maplibre|openfreemap/.test(a))).toEqual([])

  await openMap(page)
  expect(addresses.some((a) => /maplibre/.test(a))).toBe(true)
  expect(addresses).toContain('https://tiles.openfreemap.org/styles/liberty')

  // The credit: shown in full (never an (i) button), with our wording, not OpenFreeMap's.
  const credit = picker(page).locator('.maplibregl-ctrl-attrib')
  await expect(credit).toBeVisible()
  await expect(credit).not.toHaveClass(/maplibregl-compact/)
  await expect(credit.getByRole('link', { name: 'OpenFreeMap' })).toHaveAttribute(
    'href',
    'https://openfreemap.org',
  )
  await expect(credit.getByRole('link', { name: '© OpenMapTiles' })).toBeVisible()
  await expect(credit.getByRole('link', { name: '© OpenStreetMap contributors' })).toHaveAttribute(
    'href',
    'https://www.openstreetmap.org/copyright',
  )
  await expect(credit).not.toContainText('Data from')

  // No pin yet: nothing to use.
  await expect(picker(page).getByText('No pin yet.')).toBeVisible()
  await expect(useButton(page)).toBeDisabled()

  // Tap: the pin goes there.
  await tapMap(page, 0.3, 0.4)
  await expect(picker(page).getByText('Pin placed.')).toBeVisible()
  await expect(picker(page).locator('.map-pin')).toBeVisible()
  await expect(useButton(page)).toBeEnabled()
  // No position is known (location not allowed), so there is no hint.
  await expect(hint(page)).toHaveCount(0)

  await useButton(page).click()
  await expect(page.getByText(/^Chosen point: 5\d\.\d{5}, 2\d\.\d{5}$/)).toBeVisible()

  await expectNoHorizontalOverflow(page)
  await picker(page).scrollIntoViewIfNeeded()
  await expectTouchTargets(page)
  expect(errors).toEqual([])
})

test('a pin near the phone asks to meet at a public place; dragging it away removes the hint', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(PHONE)
  await fakeOpenFreeMap(context)
  await page.goto('/style-check')
  await openMap(page)

  // Location is allowed, so the map starts where the phone is, with a dot there.
  await expect
    .poll(() =>
      page.evaluate(() => document.querySelector('.map-picker canvas')?.getAttribute('aria-label')),
    )
    .toBe('Map')

  // The middle of the map is the phone's position: pinning it gets the hint.
  await page.getByRole('button', { name: 'Pin the middle of the map' }).click()
  await expect(hint(page)).toBeVisible()
  await expect(hint(page)).toHaveText(
    'This pin is close to where you are now. Meet at a public place, such as a fuel station or a car park, rather than at home.',
  )

  // Drag the pin 150 px to the right (well over a kilometre at this zoom): no hint.
  await mapBox(page)
  const pin = (await picker(page).locator('.map-pin').boundingBox())!
  const x = pin.x + pin.width / 2
  const y = pin.y + pin.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 50, y, { steps: 5 })
  await page.mouse.move(x + 150, y, { steps: 5 })
  await page.mouse.up()
  await expect(hint(page)).toHaveCount(0)
  await expect(picker(page).getByText('Pin placed.')).toBeVisible()

  // A tap back in the middle brings it back.
  await tapMap(page, 0.5, 0.5)
  await expect(hint(page)).toBeVisible()
})

test('"Show where I am" without permission says so, and the map still works', async ({
  page,
  context,
}) => {
  await context.clearPermissions()
  await fakeOpenFreeMap(context)
  await page.goto('/style-check')
  await openMap(page)
  await picker(page).getByRole('button', { name: 'Show where I am' }).click()
  await expect(
    picker(page).getByText(
      "RoadKin isn't allowed to use your location. You can still move the map.",
    ),
  ).toBeVisible()
  await tapMap(page, 0.5, 0.5)
  await expect(useButton(page)).toBeEnabled()
})

test('without a connection it says so, and Try again loads the map', async ({ page, context }) => {
  await fakeOpenFreeMap(context, { styleFails: true })
  await page.goto('/style-check')
  await page.getByRole('button', { name: 'Open the map' }).click()
  await expect(picker(page).getByRole('alert')).toContainText(
    "The map couldn't load. Check your connection and try again.",
  )
  await expect(useButton(page)).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Pin the middle of the map' })).toBeDisabled()

  await context.unrouteAll()
  await fakeOpenFreeMap(context)
  await picker(page).getByRole('button', { name: 'Try again' }).click()
  await expect(picker(page).locator('canvas.maplibregl-canvas')).toBeVisible()
  await expect(picker(page).getByRole('alert')).toHaveCount(0)
})
