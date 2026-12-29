import { categoryRows } from './categoriesFixture'
import { expect, test, type Page } from '@playwright/test'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectSosOnScreen,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
} from './helpers'
import { mockPitstop, partner, type OsmFixture, type PlaceFiles } from './pitstopMock'
import { coastQuest } from './questsMock'

/**
 * Pitstop's Services (M12 task 2, RK-192…RK-194, D58): partners first; without any, OpenStreetMap
 * places, nearest first, with "© OpenStreetMap contributors" under the list and the page; a partner's
 * page; Bike evacuation's numbers first. Signed out, as Pitstop is readable without an account
 * (D32).
 */
const RIGA = { latitude: 56.9496, longitude: 24.1052 }
const COPYRIGHT = 'https://www.openstreetmap.org/copyright'

const EAT: OsmFixture[] = [
  { id: 'n1', name: 'Kafejnīca Jūrmalā', lng: 23.77, lat: 56.97 },
  { id: 'n2', name: 'Bistro Centrs', lng: 24.11, lat: 56.95 },
  { id: 'n3', name: 'Ceļmalas krogs', lng: 24.85, lat: 57.15 },
]
const SHOP: OsmFixture[] = [
  {
    id: 'w5',
    name: 'Motocentrs',
    lng: 24.12,
    lat: 56.96,
    phone: '+371 2000 0005',
    website: 'https://motocentrs.example',
    opening_hours: 'Mo-Fr 10:00-19:00; Sa 10:00-15:00',
  },
]
const PLACES: PlaceFiles = { eat: EAT, shop: SHOP, fuel: [EAT[0]!] }

const OZOLI = partner({ id: 'p-ozoli', category: 'stay', name: 'Viesu nams Ozoli' })
const TOW = partner({
  id: 'p-tow',
  category: 'tow',
  name: 'Moto evakuācija',
  phone: '+371 2000 0002',
  website: null,
})
const DRAFT = partner({ id: 'p-draft', category: 'school', name: 'Not yet', status: 'draft' })
const PARTNERS = [OZOLI, TOW, DRAFT]

async function start(page: Page, places: PlaceFiles = PLACES, lang = 'en') {
  await startInLanguage(page, lang)
  return mockPitstop(page, PARTNERS, {
    places,
    quests: [
      {
        ...coastQuest({ id: 'q-ozoli', kind: 'partner', partners: { name: 'Viesu nams Ozoli' } }),
        partner_id: 'p-ozoli',
      },
    ],
  })
}

const credit = (page: Page) => page.getByRole('link', { name: '© OpenStreetMap contributors' })
const rowLabels = (page: Page) => page.locator('.row-link__label')
const tiles = (page: Page) => page.locator('.service-tile b')
/** A usual Tuesday at noon in Riga, so "Open now" is the same on any day the tests run. */
const TUESDAY = new Date('2027-01-12T10:00:00Z')

test('Services lists partners and, without any, OpenStreetMap places, without a credit of its own', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const server = await start(page)
  await page.goto('/pitstop')
  await expect(tiles(page)).toHaveText([
    'Places to eat',
    'Places to stay',
    'Shops',
    'Bike evacuation',
  ])
  await expect(page.locator('.service-tile__count')).toHaveText(['3', '1', '1', '1'])
  // No cover: each has its own drawing.
  for (const [index, art] of ['eat', 'stay', 'shop', 'tow'].entries()) {
    await expect(page.locator('.service-tile .pitstop-art').nth(index)).toHaveAttribute(
      'data-art',
      art,
    )
  }
  // No tile for a category with neither (Moto schools has only a draft, Rent and Service nothing).
  await expect(page.getByText('Moto schools')).toHaveCount(0)
  // The credit is at the end of each list instead (the project owner, 28 Dec 2026).
  await expect(credit(page)).toHaveCount(0)
  // The app asks for published partners itself: an admin's session reads drafts too.
  expect(server.partnerQueries[0]).toContain('status=eq.published')
  expect(errors).toEqual([])
})

test('a category without partners lists OpenStreetMap places by name, then nearest first, never sending the position', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  const server = await start(page)
  await page.goto('/pitstop')
  await page.getByRole('link', { name: /^Places to eat/ }).click()
  await expect(page.getByRole('heading', { name: 'Places to eat', level: 1 })).toBeVisible()
  await expect(rowLabels(page)).toHaveText(['Bistro Centrs', 'Ceļmalas krogs', 'Kafejnīca Jūrmalā'])
  await expect(credit(page)).toHaveAttribute('href', COPYRIGHT)
  // One line, under the list.
  await expect(page.locator('.pitstop-places + .osm-credit')).toHaveText(
    '© OpenStreetMap contributors',
  )

  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(RIGA)
  await page.getByRole('button', { name: 'Use my location' }).click()
  await expect(
    page.getByText('Nearest to where you are now, worked out on this phone and never sent.'),
  ).toBeVisible()
  await expect(rowLabels(page)).toHaveText(['Bistro Centrs', 'Kafejnīca Jūrmalā', 'Ceļmalas krogs'])
  await expect(page.locator('.pitstop-places .pitstop-km')).toHaveText([
    'Under 1 km',
    '20 km',
    '50 km',
  ])
  // Worked out on the phone: no request carries the position.
  expect(server.partnerQueries.join(' ')).not.toMatch(/56\.94|24\.10/)
  expect(errors).toEqual([])
})

test("the admin's categories: their order, names and covers; a hidden one is gone, its partner's page isn't (D86)", async ({
  page,
}) => {
  const errors = collectErrors(page)
  await startInLanguage(page, 'en')
  const rows = categoryRows().map((c) =>
    c.slug === 'stay'
      ? { ...c, hidden: true }
      : c.slug === 'tow'
        ? { ...c, position: 0 }
        : c.slug === 'shop'
          ? { ...c, cover_path: 'categories/shop/1766000000000.webp' }
          : c,
  )
  rows.push({
    slug: 'tyres',
    name: { en: 'Tyres', lv: 'Riepas' },
    icon: 'moto',
    cover_path: 'categories/tyres/1766000000000.webp',
    position: 9,
    hidden: false,
    osm_kind: null,
  })
  const tyres = partner({ id: 'p-tyres', category: 'tyres', name: 'Riepu serviss' })
  await mockPitstop(page, [OZOLI, TOW, tyres], { places: PLACES, categories: rows })
  await page.route('**/partner-media/categories/**', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    }),
  )
  await page.goto('/pitstop')
  await expect(tiles(page)).toHaveText(['Bike evacuation', 'Places to eat', 'Shops', 'Tyres'])
  // A cover takes the drawing's place, also where the category has a drawing of its own.
  for (const [name, cover] of [
    ['Shops', /categories\/shop\//],
    ['Tyres', /categories\/tyres\//],
  ] as const) {
    const tile = page.locator('.service-tile').filter({ hasText: name })
    await expect(tile.locator('.service-tile__cover')).toHaveAttribute('data-cover', cover)
    await expect(tile.locator('.pitstop-art')).toHaveCount(0)
  }
  await page.getByRole('link', { name: /^Tyres/ }).click()
  await expect(page.getByRole('heading', { name: 'Tyres', level: 1 })).toBeVisible()
  await expect(page.locator('.sub-hero img')).toHaveAttribute('data-cover', /categories\/tyres\//)
  await expect(page.getByRole('link', { name: /Riepu serviss/ })).toBeVisible()

  await page.goto('/pitstop/services/stay')
  await expect(page.getByRole('link', { name: /Viesu nams Ozoli/ })).toHaveCount(0)
  await page.goto('/pitstop/partners/p-ozoli')
  await expect(page.getByRole('heading', { name: 'Viesu nams Ozoli', level: 1 })).toBeVisible()
  await expect(page.locator('.sub-head .eyebrow')).toHaveText('Pitstop')
  expect(errors).toEqual([])
})

test('a long OpenStreetMap list asks where to look from before listing the 50 nearest', async ({
  page,
  context,
}) => {
  const many = Array.from({ length: 60 }, (_, i) => ({
    id: `n${100 + i}`,
    name: `Vieta ${100 + i}`,
    lng: 24.106 + i * 0.01,
    lat: 56.95,
  }))
  await start(page, { eat: many })
  await page.goto('/pitstop/services/eat')
  await expect(
    page.getByText('Choose where to look from to see the 50 nearest places.'),
  ).toBeVisible()
  // Nothing from OpenStreetMap listed yet, so no credit yet.
  await expect(rowLabels(page)).toHaveCount(0)
  await expect(credit(page)).toHaveCount(0)

  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(RIGA)
  await page.getByRole('button', { name: 'Use my location' }).click()
  await expect(rowLabels(page)).toHaveCount(50)
  await expect(rowLabels(page).first()).toHaveText('Vieta 100')
  await expect(credit(page)).toBeVisible()
})

test("an OpenStreetMap place's page: open now, Directions with Call and Website beside it, its hours and the credit", async ({
  page,
}) => {
  const errors = collectErrors(page)
  await page.clock.setFixedTime(TUESDAY)
  await start(page)
  await page.goto('/pitstop/services/shop')
  await page.getByRole('link', { name: /Motocentrs/ }).click()
  await expect(page.getByRole('heading', { name: 'Motocentrs', level: 1 })).toBeVisible()
  await expect(page.locator('.sub-head .eyebrow')).toHaveText('Shops')
  await expect(page.locator('.fact-chip')).toHaveText('Open now · until 19:00')
  await expect(page.locator('.partner-hours tr')).toHaveText([
    /Mon–Fri\s*10:00–19:00/,
    /Sat\s*10:00–15:00/,
    /Sun\s*Closed/,
  ])
  // One main button, first and widest, the others beside it on the same line.
  const boxes = await Promise.all(
    ['Directions', 'Call', 'Website'].map((name) => page.getByRole('link', { name }).boundingBox()),
  )
  expect(new Set(boxes.map((box) => Math.round(box!.y))).size).toBe(1)
  expect(boxes[0]!.x).toBeLessThan(boxes[1]!.x)
  expect(boxes[0]!.width).toBeGreaterThan(boxes[1]!.width * 1.5)
  await expect(page.locator('.btn-primary')).toHaveText('Directions')
  await expect(page.getByRole('link', { name: 'Call' })).toHaveAttribute('href', 'tel:+37120000005')
  await expect(page.getByRole('link', { name: 'Directions' })).toHaveAttribute(
    'href',
    /maps\.apple\.com|^geo:|google\.com\/maps/,
  )
  await expect(page.getByRole('link', { name: 'Website' })).toHaveAttribute(
    'href',
    'https://motocentrs.example',
  )
  await expect(
    page.getByText('Details from OpenStreetMap can be out of date.', { exact: false }),
  ).toBeVisible()
  await expect(credit(page)).toHaveAttribute('href', COPYRIGHT)
  // The last thing on the page.
  await expect(page.locator('.pitstop-about + .osm-credit:last-child')).toBeVisible()
  expect(errors).toEqual([])
})

test("without a cover, a category an admin added has the neutral drawing, on its tile and its partner's page", async ({
  page,
}) => {
  await startInLanguage(page, 'en')
  const rows = [
    ...categoryRows(),
    {
      slug: 'tyres',
      name: { en: 'Tyres', lv: 'Riepas' },
      icon: 'moto',
      cover_path: null,
      position: 9,
      hidden: false,
      osm_kind: null,
    },
  ]
  const tyres = partner({ id: 'p-tyres', category: 'tyres', name: 'Riepu serviss' })
  await mockPitstop(page, [tyres], { categories: rows })
  await page.goto('/pitstop')
  const tile = page.locator('.service-tile').filter({ hasText: 'Tyres' })
  await expect(tile.locator('.pitstop-art')).toHaveAttribute('data-art', 'signpost')
  await page.goto('/pitstop/partners/p-tyres')
  await expect(page.locator('.sub-hero .pitstop-art')).toHaveAttribute('data-art', 'signpost')
  await expectWordsFit(page)
})

test('hours OpenStreetMap writes in an unusual way are shown as written, with no guess', async ({
  page,
}) => {
  await page.clock.setFixedTime(TUESDAY)
  await start(page, { eat: [{ ...EAT[1]!, opening_hours: 'May-Sep: 10:00+; "call first"' }] })
  await page.goto('/pitstop/places/eat/n2')
  await expect(page.getByText('May-Sep: 10:00+; "call first"')).toBeVisible()
  await expect(page.locator('.fact-chip')).toHaveCount(0)
  await expect(page.locator('.partner-hours')).toHaveCount(0)
})

test('a partner with several places: each has its own hours, Open now and Directions', async ({
  page,
}) => {
  await page.clock.setFixedTime(TUESDAY)
  await startInLanguage(page, 'en')
  const two = partner({ id: 'p-two', category: 'stay', name: 'Divas mājas' })
  const [first] = two.partner_locations
  two.partner_locations = [
    {
      ...first!,
      id: 'l-a',
      address: 'Alejas iela 1, Rīga',
      opening_hours: { tue: [['09:00', '18:00']] },
    },
    {
      ...first!,
      id: 'l-b',
      address: 'Bērzu iela 2, Rīga',
      opening_hours: { tue: [['14:00', '18:00']] },
    },
  ]
  await mockPitstop(page, [two], { places: PLACES })
  await page.goto('/pitstop/partners/p-two')
  const places = page.locator('.pitstop-place')
  await expect(places).toHaveCount(2)
  await expect(places.nth(0).locator('.fact-chip')).toHaveText('Open now · until 18:00')
  await expect(places.nth(1).locator('.fact-chip')).toHaveText('Closed now · opens 14:00')
  await expect(places.getByRole('link', { name: 'Directions' })).toHaveCount(2)
  // The page's own buttons: no Directions, as there are two places to go to.
  await expect(page.locator('.screen-stack > .place-actions').getByRole('link')).toHaveText([
    'Call',
    'Website',
  ])
})

test("a partner's page: about, Call, Website, its place's hours and Directions, its quests; drafts never show", async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page)
  await page.goto('/pitstop')
  await page.getByRole('link', { name: /^Places to stay/ }).click()
  const row = page.getByRole('link', { name: /Viesu nams Ozoli/ })
  await expect(row).toContainText('Brīvības iela 1, Rīga')
  // Partners only here: nothing from OpenStreetMap, so no credit.
  await expect(credit(page)).toHaveCount(0)
  await row.click()

  await expect(page.getByRole('heading', { name: 'Viesu nams Ozoli', level: 1 })).toBeVisible()
  await expect(page.locator('.sub-head .eyebrow')).toHaveText('Places to stay')
  await expect(page.getByText('Rooms for riders, a covered place for bikes.')).toBeVisible()
  await expect(page.getByText('Languages spoken: Latvian, English')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Call' })).toHaveAttribute('href', 'tel:+37120000001')
  await expect(page.getByRole('link', { name: 'Website' })).toHaveAttribute(
    'href',
    'https://ozoli.example',
  )
  const hours = page.locator('.partner-hours tr')
  await expect(hours.nth(0)).toHaveText(/Mon\s*09:00–18:00/)
  await expect(hours.nth(1)).toHaveText(/Tue–Fri\s*Closed/)
  await expect(hours.nth(2)).toHaveText(/Sat\s*10:00–14:00/)
  await expect(page.getByRole('link', { name: 'Directions' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Lighthouses of the gulf' })).toHaveAttribute(
    'href',
    /\/quests\/q-ozoli$/,
  )
  await expect(credit(page)).toHaveCount(0)

  await page.goto('/pitstop/partners/p-draft')
  await expect(page.getByText("This partner isn't in Pitstop any more.")).toBeVisible()
  expect(errors).toEqual([])
})

test('a sponsored partner says so in the list and on its page, which has its cover and photos (D87, D88)', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await startInLanguage(page, 'en')
  const file = (n: number) =>
    `partners/00000000-0000-4000-8000-0000000000f1/${1766000000000 + n}.webp`
  const far = partner({
    id: 'p-far',
    category: 'stay',
    name: 'Zvejnieku sēta',
    sponsored: true,
    cover_path: file(0),
    photo_paths: [1, 2, 3, 4, 5, 6].map(file),
  })
  await mockPitstop(page, [far, OZOLI], { places: PLACES })
  await page.route('**/partner-media/partners/**', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    }),
  )
  await page.goto('/pitstop/services/stay')
  const partners = page.locator('.pitstop-partner')
  // The label moves nobody up: still by name.
  await expect(partners.nth(0)).toContainText('Viesu nams Ozoli')
  await expect(partners.nth(0)).not.toContainText('Sponsored')
  await expect(partners.nth(1)).toContainText('Zvejnieku sēta')
  await expect(partners.nth(1).getByText('Sponsored', { exact: true })).toBeVisible()
  await partners.nth(1).getByRole('link').click()
  await expect(page.getByText('Sponsored', { exact: true })).toBeVisible()
  await expect(page.locator('.sub-hero img')).toHaveAttribute('data-cover', /partners\//)
  await expect(page.locator('.sub-hero .art')).toHaveCount(0)
  await expect(page.locator('.partner-photos img')).toHaveCount(6)
  await expect(page.getByRole('img', { name: 'Photo 6 of Zvejnieku sēta' })).toBeAttached()
  await expectNoHorizontalOverflow(page)
  expect(errors).toEqual([])
})

test('Bike evacuation shows each number first, as a 54 px Call button', async ({ page }) => {
  await start(page)
  await page.goto('/pitstop/services/tow')
  const call = page.getByRole('link', { name: 'Call +371 2000 0002' })
  await expect(call).toHaveAttribute('href', 'tel:+37120000002')
  expect((await call.boundingBox())?.height).toBeGreaterThanOrEqual(54)
})

test('Services that fail to load say so, and Try again works', async ({ page }) => {
  const server = await start(page)
  server.failPartners(true)
  await page.goto('/pitstop')
  await expect(page.getByRole('alert')).toHaveText(/Services couldn't load/)
  server.failPartners(false)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(tiles(page)).toHaveCount(4)
})

/** Every category filled, and one an admin added: nine, so the last tile stands alone in its row. */
async function startFull(page: Page, lang: string, extra: boolean) {
  await startInLanguage(page, lang)
  const rows = categoryRows()
  if (extra) {
    rows.push({
      slug: 'clothing-repair',
      name: {
        en: 'Motorcycle clothing and helmet repair workshops',
        lv: 'Motociklistu apģērbu un aizsargķiveru remontdarbnīcas',
        ru: 'Мастерские по ремонту мотоэкипировки и шлемов',
      },
      icon: 'moto',
      cover_path: null,
      position: 9,
      hidden: false,
      osm_kind: null,
    })
  }
  const partners = rows.map((row) =>
    partner({ id: `p-${row.slug}`, category: row.slug, name: `Partneris ${row.position}` }),
  )
  const own = partners.filter((one) => one.category !== 'shop' && one.category !== 'eat')
  await mockPitstop(page, own, { places: PLACES, categories: rows })
}

for (const lang of LANGUAGE_CODES) {
  for (const width of [360, 412]) {
    test(`the drawings at ${width} px: edge to edge, clear of the text, no hole at the end (${lang})`, async ({
      page,
    }, testInfo) => {
      // Two Pitstops and four pages, with a screenshot of each.
      test.slow()
      await page.setViewportSize({ width, height: 860 })
      for (const extra of [false, true]) {
        await startFull(page, lang, extra)
        await page.goto('/pitstop')
        const tile = page.locator('.service-tile')
        await expect(tile).toHaveCount(extra ? 9 : 8)
        // Every tile says how many.
        await expect(page.locator('.service-tile__count')).toHaveText(
          extra
            ? ['3', '1', '1', '1', '1', '1', '1', '1', '1']
            : ['3', '1', '1', '1', '1', '1', '1', '1'],
        )
        await expect(page.locator('.finish-route')).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        const faults = await tile.evaluateAll(async (tiles) => {
          const out: string[] = []
          for (const el of tiles) {
            const name = el.querySelector('b')!.textContent
            const box = el.getBoundingClientRect()
            const picture = el.querySelector('.pitstop-art > *')!
            if (picture instanceof HTMLImageElement) {
              await picture.decode()
              // A full pixel of the file for each of a 3x phone's.
              if (picture.naturalWidth < picture.getBoundingClientRect().width * 3)
                out.push(`${name}: too small a file to be sharp`)
            }
            // Up to the tile's top and sides (inside its 1 px line): nothing cut off in mid-air.
            const art = picture.getBoundingClientRect()
            if (art.top - box.top > 1.5 || art.left - box.left > 1.5 || box.right - art.right > 1.5)
              out.push(`${name}: the drawing stops short of the tile's edge`)
            // The arrow stands in the count's row: both under the name, neither on the other.
            const parts = [
              picture,
              ...el.querySelectorAll('b, .service-tile__count, .service-tile__next'),
            ]
            const boxes = parts.map((part) => part.getBoundingClientRect())
            boxes.forEach((a, i) => {
              if (
                a.left < box.left ||
                a.right > box.right ||
                a.top < box.top ||
                a.bottom > box.bottom
              )
                out.push(`${name}: part ${i} is cut off`)
              boxes.slice(i + 1).forEach((b, j) => {
                if (
                  a.left < b.right &&
                  b.left < a.right &&
                  a.top < b.bottom - 0.5 &&
                  b.top < a.bottom - 0.5
                )
                  out.push(`${name}: part ${i} runs into part ${i + 1 + j}`)
              })
            })
          }
          // No hole beside the last one.
          const last = tiles.at(-1)!.getBoundingClientRect()
          const list = tiles[0]!.closest('ul')!.getBoundingClientRect()
          if (Math.abs(last.right - list.right) > 1) out.push('a hole at the end')
          return out
        })
        expect(faults).toEqual([])
        // The empty Top: the route, then its line beside it, so Services starts high on the screen.
        const line = (await page.locator('.podium-none p').boundingBox())!
        const route = (await page.locator('.finish-route').boundingBox())!
        expect(line.x).toBeGreaterThanOrEqual(route.x + route.width)
        expect((await page.locator('#pitstop-services').boundingBox())!.y).toBeLessThan(390)
        await expectNoHorizontalOverflow(page)
        await expectWordsFit(page)
        await page.locator('.screen').evaluate((el) => (el.style.overflow = 'visible'))
        await page.setViewportSize({ width, height: 1600 })
        await page.screenshot({
          path: testInfo.outputPath(`pitstop-${lang}-${width}${extra ? '-nine' : ''}.png`),
        })
        await page.setViewportSize({ width, height: 860 })
      }

      // The same drawing over a category's name, a place's and a partner's: across the screen from
      // its top, behind Back and SOS but never behind the name.
      for (const [path, art, shot] of [
        ['/pitstop/services/eat', 'eat', 'category'],
        ['/pitstop/places/shop/w5', 'shop', 'place'],
        ['/pitstop/partners/p-rent', 'rent', 'partner'],
        ['/pitstop/services/clothing-repair', 'signpost', 'new-category'],
      ] as const) {
        await page.goto(path)
        const drawing = page.locator('.sub-hero .pitstop-art')
        await expect(drawing).toHaveAttribute('data-art', art)
        await expect(drawing).toHaveAttribute('aria-hidden', 'true')
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
        await page.evaluate(() => document.fonts.ready)
        const box = (await drawing.boundingBox())!
        const head = (await page.locator('.sub-head').boundingBox())!
        expect(box).toMatchObject({ x: 0, y: 0, width, height: width / 2 })
        expect(box.y + box.height).toBeLessThanOrEqual(head.y)
        expect(head.y - box.height).toBeLessThan(20)
        await page.screenshot({ path: testInfo.outputPath(`${shot}-${lang}-${width}.png`) })
      }
    })
  }
}

for (const lang of LANGUAGE_CODES) {
  test(`Pitstop fits a phone (${lang})`, async ({ page, context }) => {
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation(RIGA)
    await start(page, PLACES, lang)
    for (const path of [
      '/pitstop',
      '/pitstop/services/eat',
      '/pitstop/places/shop/w5',
      '/pitstop/partners/p-ozoli',
      '/pitstop/services/tow',
    ]) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await expectSosOnScreen(page)
    }
  })
}
