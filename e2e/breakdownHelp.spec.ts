import { expect, test, type Page } from '@playwright/test'
import {
  collectErrors,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  openSosByHolding,
  startInLanguage,
} from './helpers'
import { mockPitstop, partner, type PlaceFiles } from './pitstopMock'

/**
 * A breakdown in the SOS sheet (M12 task 2, part 3; RK-237, RK-005): Bike evacuation's numbers and
 * the nearest bike service, under Call 112 and the help request, measured on the phone from the
 * sheet's position and never sent. Signed out too: SOS works for everyone.
 */
test.use({ reducedMotion: 'reduce' })

const RIGA = { latitude: 56.9496, longitude: 24.1052, accuracy: 12 }
const sheet = (page: Page) => page.getByRole('dialog', { name: 'SOS' })
const card = (page: Page) => page.locator('.sheet .breakdown-help')
const choose = (page: Page, name: string) =>
  sheet(page).getByRole('button', { name, exact: true }).click()

const TOW_NEAR = partner({
  id: 'p-tow-riga',
  category: 'tow',
  name: 'Rīgas evakuācija',
  phone: '+371 2000 0002',
  website: null,
})
const TOW_FAR = partner({
  id: 'p-tow-far',
  category: 'tow',
  name: 'Latgales evakuācija',
  phone: '+371 2000 0003',
  website: null,
  partner_locations: [
    {
      id: 'far-place',
      partner_id: 'p-tow-far',
      name: null,
      address: 'Rēzekne',
      lat: 56.51,
      lng: 27.33,
      opening_hours: null,
    },
  ],
})
const OSM_SERVICE: PlaceFiles = {
  service: [
    { id: 'n9', name: 'Moto serviss Jelgava', lng: 23.72, lat: 56.65, phone: '+371 2000 0009' },
    { id: 'n8', name: 'Moto serviss Rīga', lng: 24.12, lat: 56.96 },
  ],
}

async function start(page: Page, partners = [TOW_FAR, TOW_NEAR], places: PlaceFiles = OSM_SERVICE) {
  await startInLanguage(page, 'en')
  return mockPitstop(page, partners, { places })
}

test('Breakdown lists Bike evacuation and the nearest bike service, nearest first, never sending the position', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(RIGA)
  const server = await start(page)
  await page.goto('/')
  await openSosByHolding(page)
  await choose(page, 'Accident')
  await expect(card(page)).toHaveCount(0)

  await choose(page, 'Breakdown')
  await expect(card(page).getByRole('heading', { name: 'Get the bike home' })).toBeVisible()
  const calls = card(page).getByRole('link', { name: /^Call \+371/ })
  await expect(calls).toHaveText(['Call +371 2000 0002', 'Call +371 2000 0003'])
  await expect(calls.first()).toHaveAttribute('href', 'tel:+37120000002')
  await expect(card(page)).toContainText('Nearest bike service')
  await expect(card(page)).toContainText('Moto serviss Rīga')
  await expect(card(page)).not.toContainText('Moto serviss Jelgava')
  await expect(card(page).getByRole('link', { name: 'Directions' })).toBeVisible()
  // From OpenStreetMap: the credit goes with it.
  await expect(
    card(page).getByRole('link', { name: '© OpenStreetMap contributors' }),
  ).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright')
  // Call 112 stays first in the sheet.
  const first = await sheet(page).evaluate(
    (el) => el.querySelector('.sheet__body a, .sheet__body button')?.textContent,
  )
  expect(first).toBe('Call 112')
  expect(server.partnerQueries.join(' ')).not.toMatch(/56\.94|24\.10/)

  await choose(page, 'Out of fuel')
  await expect(card(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a bike service partner comes before OpenStreetMap, and nothing shows without either', async ({
  page,
}) => {
  const service = partner({ id: 'p-service', category: 'service', name: 'Moto Darbnīca' })
  await start(page, [service])
  await page.goto('/')
  await openSosByHolding(page)
  await choose(page, 'Breakdown')
  await expect(card(page)).toContainText('Moto Darbnīca')
  await expect(card(page)).not.toContainText('Moto serviss')
  await expect(card(page).getByRole('link', { name: '© OpenStreetMap contributors' })).toHaveCount(
    0,
  )
})

test('without tow or service, or without a network, a breakdown looks as before', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const server = await start(page, [], { service: [] })
  await page.goto('/')
  await openSosByHolding(page)
  await choose(page, 'Breakdown')
  await expect(sheet(page).getByRole('link', { name: 'Call 112' })).toBeVisible()
  await expect(card(page)).toHaveCount(0)

  await page.keyboard.press('Escape')
  server.failPartners(true)
  await openSosByHolding(page)
  await choose(page, 'Breakdown')
  await expect(sheet(page).getByRole('link', { name: 'Call 112' })).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  // The failed read is the only error: nothing breaks in the sheet.
  expect(errors.filter((e) => !/500/.test(e))).toEqual([])
})

for (const lang of LANGUAGE_CODES) {
  test(`the breakdown card fits a phone (${lang})`, async ({ page, context }) => {
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation(RIGA)
    await startInLanguage(page, lang)
    await mockPitstop(page, [TOW_NEAR], { places: OSM_SERVICE })
    await page.goto('/')
    await openSosByHolding(page, page.locator('button.sos'))
    await page.locator('.sheet .sos-choice').nth(1).click()
    await expect(card(page)).toBeVisible()
    await expectWordsFit(page)
    await expectTouchTargets(page)
  })
}
