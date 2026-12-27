import { expect, test, type Page } from '@playwright/test'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectSosOnScreen,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
} from './helpers'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { mockPitstop, partner } from './pitstopMock'
import { coastQuest, mockQuestsServer } from './questsMock'

/**
 * The Map tab (M12 task 5, RK-076): its layers from partners, our own OpenStreetMap files and
 * published quests; what a tap finds opens its page; the rider's own place never leaves the phone.
 * Signed out: the map is open to everyone. No Riders or Radar layer (D30, D44).
 */
test.use({ reducedMotion: 'reduce' })

/** The rider stands here, so the map opens with this point in its middle. */
const HERE = { latitude: 57.0, longitude: 24.5 }
const at = (lng = 0) => ({ lng: HERE.longitude + lng, lat: HERE.latitude })

async function start(page: Page, lang = 'en') {
  await page.context().grantPermissions(['geolocation'])
  await page.context().setGeolocation({ ...HERE, accuracy: 10 })
  await fakeOpenFreeMap(page.context())
  await startInLanguage(page, lang)
  const garage = partner({
    id: 'p-garage',
    category: 'service',
    name: 'Moto Darbnīca',
    sponsored: true,
  })
  Object.assign(garage.partner_locations[0], at())
  const quest = coastQuest()
  quest.quest_checkpoints = [{ ...quest.quest_checkpoints[0], ...at(0.0001) }]
  await mockQuestsServer(page, [quest, coastQuest({ id: 'q-draft', status: 'draft' })])
  return mockPitstop(page, [garage], {
    places: {
      fuel: [{ id: 'n1', name: 'Circle K', ...at(-0.0001) }],
      eat: [{ id: 'n2', name: 'Ceļmalas krogs', ...at(0.0002) }],
      view: [{ id: 'n3', name: '', ...at() }],
      service: [],
    },
  })
}

const layer = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Layers' }).getByRole('button', { name })
const found = (page: Page) => page.locator('.map-found__row b')

/** Taps the middle of the map, once it is drawn there. */
async function tapMiddle(page: Page) {
  const canvas = page.locator('.layer-map__canvas')
  await expect(
    page.getByRole('button', { name: /Show where I am|Parādīt|Показать, где/ }),
  ).toBeVisible()
  const box = (await canvas.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

test('a tap finds the partner, fuel and checkpoint there; each opens its page, and Back finds the map as it was', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const asked: string[] = []
  page.on('request', (request) => asked.push(request.url() + (request.postData() ?? '')))
  const server = await start(page)
  await page.goto('/map')
  await expect(page.getByRole('heading', { name: 'Map', level: 1 })).toBeVisible()
  await expect(
    page
      .locator('.maplibregl-ctrl-attrib')
      .getByRole('link', { name: '© OpenStreetMap contributors' }),
  ).toBeVisible()
  await expect(async () => {
    await tapMiddle(page)
    await expect(found(page)).toHaveText(['Moto Darbnīca', 'Circle K', 'Daugavgrīva'], {
      timeout: 500,
    })
  }).toPass()
  await expect(page.locator('.map-found')).toContainText('Sponsored')
  await expect(page.locator('.map-found')).toContainText('Lighthouses of the gulf')
  // Riders and radar are no layers.
  await expect(page.getByRole('group', { name: 'Layers' }).getByRole('button')).toHaveText([
    'Garages',
    'Food',
    'Fuel',
    'Views',
    'Checkpoints',
  ])
  expect(server.partnerQueries[0]).toContain('status=eq.published')

  await page.getByRole('link', { name: /Circle K/ }).click()
  await expect(page.getByRole('heading', { name: 'Circle K', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(async () => {
    await tapMiddle(page)
    await expect(found(page)).toHaveCount(3, { timeout: 500 })
  }).toPass()
  await page.getByRole('link', { name: /Daugavgrīva/ }).click()
  await expect(page).toHaveURL(/\/quests\/q-coast$/)

  // Where the rider is stays on the phone.
  expect(asked.filter((one) => /24\.50*[^1-9]|57\.0000/.test(one))).toEqual([])
  expect(errors).toEqual([])
})

test('layers are turned on and off, read only when shown, and remembered', async ({ page }) => {
  const errors = collectErrors(page)
  await start(page)
  const files: string[] = []
  page.on('request', (request) => {
    const file = /places\/(\w+)\.geojson/.exec(request.url())?.[1]
    if (file) files.push(file)
  })
  await page.goto('/map')
  await expect(layer(page, 'Fuel')).toHaveAttribute('aria-pressed', 'true')
  await expect(layer(page, 'Food')).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => files.sort()).toEqual(['fuel', 'service'])
  for (const name of ['Garages', 'Fuel', 'Checkpoints', 'Food', 'Views']) {
    await layer(page, name).click()
  }
  await expect(async () => {
    await tapMiddle(page)
    // A viewpoint without a name says what it is.
    await expect(found(page)).toHaveText(['Viewpoint', 'Ceļmalas krogs'], { timeout: 500 })
  }).toPass()
  await page.locator('.map-found').getByRole('button', { name: 'Close' }).click()
  await expect(found(page)).toHaveCount(0)

  await page.reload()
  await expect(layer(page, 'Food')).toHaveAttribute('aria-pressed', 'true')
  await expect(layer(page, 'Fuel')).toHaveAttribute('aria-pressed', 'false')
  expect(errors).toEqual([])
})

test('a layer that could not be read says so; the rest of the map works', async ({ page }) => {
  const server = await start(page)
  server.failPartners(true)
  await page.goto('/map')
  await expect(page.getByText(/^Some places couldn't load/)).toBeVisible()
  // Turned off and on again, it is asked for again.
  server.failPartners(false)
  await layer(page, 'Garages').click()
  await layer(page, 'Garages').click()
  await expect(page.getByText(/^Some places couldn't load/)).toHaveCount(0)
})

test('without the map itself: what is wrong, and Try again', async ({ page }) => {
  await fakeOpenFreeMap(page.context(), { styleFails: true })
  await startInLanguage(page, 'en')
  await mockQuestsServer(page, [])
  await mockPitstop(page)
  await page.goto('/map')
  await expect(page.getByRole('alert')).toContainText("The map couldn't load")
  await page.context().unrouteAll()
  await fakeOpenFreeMap(page.context())
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('button', { name: 'Show where I am' })).toBeVisible()
})

for (const lang of LANGUAGE_CODES) {
  test(`the map with places found fits a phone (${lang})`, async ({ page }, testInfo) => {
    await start(page, lang)
    await page.goto('/map')
    await expect(async () => {
      await tapMiddle(page)
      await expect(found(page)).toHaveCount(3, { timeout: 500 })
    }).toPass()
    await page.evaluate(() => document.fonts.ready)
    await expect(page.getByText(text(lang, 'screens.map.found'))).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await expectWordsFit(page)
    await expectTouchTargets(page)
    await expectSosOnScreen(page)
    await page.screenshot({ path: testInfo.outputPath(`map-${lang}.png`) })
    await page.locator('.map-found .iconbtn').click()
    await page.screenshot({ path: testInfo.outputPath(`map-dots-${lang}.png`) })
  })
}
