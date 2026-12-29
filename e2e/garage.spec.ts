import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { bike, isoDay, mockGarageServer, serviceItem, type GarageServer } from './garageMock'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectSettled,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
  toastRegion,
} from './helpers'
import { kinRow, ELINA, mockKinServer } from './kinMock'
import { expectNoMetadata, inspect, phonePhoto, storedPhoto } from './phonePhoto'
import { mockProfileServer, type ProfileServer } from './profileMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * The Garage (M4.3, RK-165…RK-167, RK-209, RK-220, D41): adding and editing bikes, the main bike,
 * photos (re-encoded on the phone: at most 1600 px, no EXIF or GPS), the odometer, service items
 * with Done, Home's Garage card, the Ride button's icon and Privacy › My bikes, at 390×844 and on
 * a small phone in every language. A fake Supabase answers (garageMock.ts).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const h1 = (page: Page) => page.getByRole('heading', { level: 1 })

let profile: ProfileServer

async function start(page: Page, lang = 'en', seed?: Parameters<typeof mockGarageServer>[1]) {
  await mockSupabaseAuth(page)
  profile = await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  await mockKinServer(page, { kin: [kinRow(ELINA)] })
  const server = await mockGarageServer(page, seed)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return server
}

async function addBike(page: Page, fields: { maker?: string; model: string; type?: string }) {
  await page.getByRole('link', { name: 'Add bike' }).click()
  await expect(h1(page)).toHaveText('Add a bike')
  if (fields.maker) await page.getByLabel('Manufacturer').fill(fields.maker)
  await page.getByLabel('Model').fill(fields.model)
  if (fields.type) await page.getByRole('radio', { name: fields.type }).check({ force: true })
  await page.getByRole('button', { name: 'Save bike' }).click()
}

test.describe('Garage (390×844)', () => {
  test('a rider adds a first bike with few fields: it is Main; engine size and odometer come later', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const server = await start(page)
    await page.goto('/garage')
    await expect(page.getByText('No bikes yet. Add the one you ride.')).toBeVisible()

    // Add bike asks for neither the engine size nor the odometer (the owner's change, 23 Dec 2026).
    await page.getByRole('link', { name: 'Add bike' }).click()
    await expect(page.getByLabel('Model')).toBeVisible()
    await expect(page.getByLabel('Engine size', { exact: true })).toHaveCount(0)
    await expect(page.getByLabel('Odometer now')).toHaveCount(0)
    await page.getByRole('button', { name: 'Back' }).click()

    await addBike(page, { maker: ' Honda ', model: 'Africa Twin', type: 'Adventure' })
    await expect(toastRegion(page)).toHaveText('Bike added.')
    await expect(h1(page)).toHaveText('Honda Africa Twin')
    await expect(page.locator('.main-pill')).toHaveText('Main')
    expect(server.bikes).toMatchObject([
      { manufacturer: 'Honda', model: 'Africa Twin', type: 'adventure', cc: null, is_main: true },
    ])
    expect(server.readings).toEqual([])

    // The odometer on the bike's page, the engine size in Edit bike.
    await expect(page.getByText('Not entered yet')).toBeVisible()
    await page.getByLabel('New reading').fill('12 480')
    await page.getByRole('button', { name: 'Save reading' }).click()
    await expect(toastRegion(page)).toHaveText('Odometer saved.')
    await page.getByRole('link', { name: 'Edit bike' }).click()
    // The bike's page has "Add engine size" too: fill Edit bike's own field, once it is there.
    await expect(h1(page)).toHaveText('Edit bike')
    await page.getByLabel('Engine size', { exact: true }).fill('1084')
    await page.getByRole('button', { name: 'Save bike' }).click()
    await expect(h1(page)).toHaveText('Honda Africa Twin')
    await expect(page.getByText('Adventure · 1,084 cc · 12,480 km')).toBeVisible()
    expect(server.bikes[0]).toMatchObject({ cc: 1084 })
    expect(server.readings.map((r) => r.km)).toEqual([12480])

    // Back goes to the Garage, not to a form.
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(h1(page)).toHaveText('Garage')
    expect(errors).toEqual([])
  })

  test('the form says what is wrong before anything is saved', async ({ page }) => {
    const vespa = bike('Vespa', { manufacturer: 'Piaggio', type: 'scooter', is_main: true })
    const server = await start(page, 'en', { bikes: [vespa] })
    await page.goto('/garage/new')
    await page.getByRole('button', { name: 'Save bike' }).click()
    await expect(page.getByRole('alert')).toHaveText('Enter the model, up to 80 characters.')
    await expect(page.getByLabel('Model')).toBeFocused()
    expect(server.bikes).toHaveLength(1)

    // The engine size, in Edit bike.
    await page.goto(`/garage/${vespa.id}/edit`)
    await page.getByLabel('Engine size', { exact: true }).fill('20')
    await page.getByRole('button', { name: 'Save bike' }).click()
    await expect(page.getByRole('alert')).toHaveText(
      'Enter an engine size from 49 to 3000 cc, or leave it empty.',
    )
    await expect(page.getByLabel('Engine size', { exact: true })).toBeFocused()
    expect(server.bikes[0]).toMatchObject({ cc: null })
  })

  test('another bike can be made Main from the list; the old one stays', async ({ page }) => {
    const server = await start(page, 'en', {
      bikes: [bike('Africa Twin', { manufacturer: 'Honda', type: 'adventure', is_main: true })],
    })
    await page.goto('/garage')
    await addBike(page, { maker: 'Yamaha', model: 'MT-07', type: 'Naked' })
    await expect(h1(page)).toHaveText('Yamaha MT-07')
    await expect(page.getByText('Your main bike is on the Ride button and on Home.')).toBeVisible()

    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('button', { name: 'Set as main: Yamaha MT-07' }).click()
    await expect(toastRegion(page)).toHaveText('Yamaha MT-07 is now your main bike.')
    await expect(page.locator('.bike-row').first()).toContainText('Yamaha MT-07')
    await expect(page.locator('.bike-row').first().locator('.main-pill')).toBeVisible()
    expect(server.bikes.filter((b) => b.is_main).map((b) => b.model)).toEqual(['MT-07'])
  })

  test("the Garage shows each bike's next service (M8 task 4)", async ({ page }) => {
    const main = bike('Africa Twin', { manufacturer: 'Honda', type: 'adventure', is_main: true })
    const other = bike('MT-07', { manufacturer: 'Yamaha', type: 'naked' })
    await start(page, 'en', {
      bikes: [main, other],
      readings: [{ bike_id: main.id, km: 15000, read_at: new Date().toISOString() }],
      items: [serviceItem(main.id, 'oil', { interval_km: 6000, last_done_km: 9500 })],
    })
    await page.goto('/garage')
    const row = (name: string) => page.locator('.bike-row').filter({ hasText: name })
    await expect(row('Africa Twin').locator('.bike-row__service')).toHaveText(
      'Next: Oil · in about 500 km',
    )
    await expect(row('Africa Twin').locator('.bike-row__service')).toHaveClass(/is-soon/)
    // Nothing counted on the other bike: nothing said.
    await expect(row('MT-07')).toBeVisible()
    await expect(row('MT-07').locator('.bike-row__service')).toHaveCount(0)
  })

  test("the engine size is added and changed on the bike's page, by the odometer (F9)", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const honda = bike('Africa Twin', { manufacturer: 'Honda', type: 'adventure', is_main: true })
    const server = await start(page, 'en', { bikes: [honda] })
    await page.goto(`/garage/${honda.id}`)
    const field = page.getByLabel('Add engine size')
    await field.fill('20')
    await page.getByRole('button', { name: 'Save engine size' }).click()
    await expect(page.getByRole('alert')).toHaveText(
      'Enter an engine size from 49 to 3000 cc, or leave it empty.',
    )
    expect(server.bikes[0]).toMatchObject({ cc: null })

    await field.fill('1 084')
    await page.getByRole('button', { name: 'Save engine size' }).click()
    await expect(toastRegion(page)).toHaveText('Engine size saved.')
    expect(server.bikes[0]).toMatchObject({ cc: 1084 })
    await expect(page.getByText('Adventure · 1,084 cc')).toBeVisible()
    await page.getByLabel('Change engine size').fill('1100')
    await page.getByRole('button', { name: 'Save engine size' }).click()
    await expect(page.getByText('Adventure · 1,100 cc')).toBeVisible()
    expect(server.bikes[0]).toMatchObject({ cc: 1100 })
    expect(errors).toEqual([])
  })

  test('a bike made from the old motorcycle text asks to be completed', async ({ page }) => {
    const server = await start(page, 'en', { bikes: [bike('Ténéré 700', { is_main: true })] })
    await page.goto('/garage')
    await expect(page.getByText('Complete this bike')).toBeVisible()
    await page.getByRole('link', { name: /Ténéré 700/ }).click()
    await page.getByRole('link', { name: 'Complete bike' }).click()
    await expect(page.getByLabel('Model')).toHaveValue('Ténéré 700')
    await page.getByLabel('Manufacturer').fill('Yamaha')
    await page.getByRole('radio', { name: 'Adventure' }).check({ force: true })
    await page.getByRole('button', { name: 'Save bike' }).click()
    await expect(h1(page)).toHaveText('Yamaha Ténéré 700')
    await expect(page.getByText('Complete your bike')).toHaveCount(0)
    expect(server.bikes[0]).toMatchObject({ manufacturer: 'Yamaha', type: 'adventure' })
  })

  test('a phone photo is uploaded at most 1600 px wide, the right way up, with no EXIF or GPS', async ({
    page,
  }) => {
    const server = await start(page, 'en', {
      bikes: [bike('Africa Twin', { manufacturer: 'Honda', type: 'adventure', is_main: true })],
    })
    const id = server.bikes[0].id
    await page.goto(`/garage/${id}`)
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Add photo' }).click()
    await (
      await chooser
    ).setFiles({ name: 'bike.jpg', mimeType: 'image/jpeg', buffer: await phonePhoto(page) })

    await expect(page.locator('.bike-photos li')).toHaveCount(1)
    await expect(page.locator('.bike-cover img')).toHaveAttribute('src', /^blob:/)
    const [path, file] = [...server.files.entries()][0]
    expect(path).toMatch(new RegExp(`/${id}/[0-9]+\\.(webp|jpg)$`))
    expectNoMetadata(file.bytes)
    const seen = await inspect(page, file.bytes, file.contentType)
    // The phone photo is 1600 × 1200 stored sideways: shown the right way up, portrait.
    expect(seen).toMatchObject({ width: 1200, height: 1600, upper: 'red', lower: 'blue' })
    // Recorded with its size (F7), so Home's card has its shape from the first frame.
    expect(server.photos).toMatchObject([
      { bike_id: id, path, position: 0, width: 1200, height: 1600 },
    ])

    await page.getByRole('button', { name: 'Remove the cover photo of Honda Africa Twin' }).click()
    await expect(page.locator('.bike-photos li')).toHaveCount(0)
    expect(server.files.size).toBe(0)
  })

  test('a new odometer reading, and deleting a bike with two taps', async ({ page }) => {
    const main = bike('MT-07', { manufacturer: 'Yamaha', type: 'naked', is_main: true })
    const older = bike('Africa Twin', { manufacturer: 'Honda', created_at: '2026-12-01T10:00:00Z' })
    const server = await start(page, 'en', { bikes: [older, main] })
    await page.goto(`/garage/${main.id}`)
    await expect(page.getByText('Not entered yet')).toBeVisible()
    // Found in M4's live test: the cards' content kept off their edges, and Delete bike a real
    // button, as wide and as tall as Edit bike.
    for (const card of await page.locator('.bike-card').all()) {
      const outer = (await card.boundingBox())!
      const first = (await card.locator(':scope > *').first().boundingBox())!
      expect(first.x - outer.x).toBeGreaterThanOrEqual(12)
      expect(first.y - outer.y).toBeGreaterThanOrEqual(12)
    }
    const edit = (await page.getByRole('link', { name: 'Edit bike' }).boundingBox())!
    const del = (await page.getByRole('button', { name: 'Delete bike' }).boundingBox())!
    expect(Math.abs(del.width - edit.width)).toBeLessThan(1)
    expect(Math.abs(del.height - edit.height)).toBeLessThan(1)
    await page.getByLabel('New reading').fill('8 200')
    await page.getByRole('button', { name: 'Save reading' }).click()
    await expect(toastRegion(page)).toHaveText('Odometer saved.')
    await expect(page.locator('.bike-odo')).toHaveText('8,200 km')

    const remove = page.getByRole('button', { name: 'Delete bike' })
    await remove.click()
    await expect(page.getByRole('button', { name: 'Tap again to delete' })).toBeVisible()
    expect(server.bikes).toHaveLength(2)
    await page.getByRole('button', { name: 'Tap again to delete' }).click()
    await expect(toastRegion(page)).toHaveText('Yamaha MT-07 deleted.')
    await expect(h1(page)).toHaveText('Garage')
    // The bike left becomes Main.
    expect(server.bikes).toMatchObject([{ model: 'Africa Twin', is_main: true }])
  })
})

const rideIcon = (page: Page) => page.locator('.tab--center use')

test.describe('Service, Home and the Ride button (390×844)', () => {
  test('a service item: added, due soon, Done saves the odometer, then edited and deleted', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const main = bike('Africa Twin', { manufacturer: 'Honda', type: 'adventure', is_main: true })
    const server = await start(page, 'en', {
      bikes: [main],
      readings: [{ bike_id: main.id, km: 15000, read_at: new Date().toISOString() }],
    })
    await page.goto(`/garage/${main.id}`)
    await expect(page.getByText(/^No service reminders yet/)).toBeVisible()

    await page.getByRole('link', { name: 'Add service item' }).click()
    await expect(h1(page)).toHaveText('Add service item')
    // A forced tap doesn't wait for the screen to stop sliding, and would land beside the choice.
    await expectSettled(page)
    await page.getByRole('radio', { name: 'Oil' }).check({ force: true })
    await page.getByLabel('Km', { exact: true }).fill('6 000')
    await page.getByLabel('Months', { exact: true }).fill('12')
    await page.getByLabel('Odometer', { exact: true }).fill('9 500')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(toastRegion(page)).toHaveText('Service item added.')
    await expect(h1(page)).toHaveText('Honda Africa Twin')
    expect(server.items).toMatchObject([
      {
        kind: 'oil',
        name: null,
        interval_km: 6000,
        interval_months: 12,
        last_done_km: 9500,
        last_done_on: null,
      },
    ])
    const row = page.locator('.service-row').filter({ hasText: 'Oil' })
    await expect(row.locator('.service-when')).toHaveText('in about 500 km')
    await expect(row.locator('.service-when')).toHaveClass(/is-soon/)

    // Done: today, at the odometer now, which also becomes a reading from the service.
    await page.getByRole('button', { name: 'Oil: mark as done today' }).click()
    await expect(page.getByLabel('Odometer now', { exact: true })).toHaveValue('15000')
    await page.getByLabel('Odometer now', { exact: true }).fill('15 200')
    await page.getByRole('button', { name: 'Done today' }).click()
    await expect(toastRegion(page)).toHaveText('Oil: done. Counting again from today.')
    const today = await page.evaluate(() => {
      const d = new Date()
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    })
    expect(server.items[0]).toMatchObject({ last_done_km: 15200, last_done_on: today })
    expect(server.readings.at(-1)).toMatchObject({ km: 15200, source: 'service' })
    await expect(page.locator('.service-row .service-when')).toContainText(
      'in about 6,000 km · by ',
    )
    await expect(page.locator('.bike-odo')).toHaveText('15,200 km')

    // Edit, then delete with two taps.
    await page.getByRole('link', { name: /^Oil/ }).click()
    await expect(h1(page)).toHaveText('Edit service item')
    await expect(page.getByLabel('Km', { exact: true })).toHaveValue('6000')
    await page.getByLabel('Km', { exact: true }).fill('5000')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(toastRegion(page)).toHaveText('Saved.')
    expect(server.items[0].interval_km).toBe(5000)
    await page.getByRole('link', { name: /^Oil/ }).click()
    await page.getByRole('button', { name: 'Delete service item' }).click()
    await page.getByRole('button', { name: 'Tap again to delete' }).click()
    await expect(toastRegion(page)).toHaveText('Oil deleted.')
    await expect(page.getByText(/^No service reminders yet/)).toBeVisible()
    expect(server.items).toEqual([])
    expect(errors).toEqual([])
  })

  test('the service form says what is wrong before anything is saved', async ({ page }) => {
    const main = bike('Africa Twin', { manufacturer: 'Honda', is_main: true })
    const server = await start(page, 'en', { bikes: [main] })
    await page.goto(`/garage/${main.id}/service/new`)
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('alert')).toHaveText('Enter how often: in km, in months or both.')
    await expect(page.getByLabel('Km', { exact: true })).toBeFocused()
    await page.getByRole('radio', { name: 'Other' }).check({ force: true })
    await page.getByLabel('Months', { exact: true }).fill('24')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('alert')).toHaveText('Enter a name, up to 40 characters.')
    await expect(page.getByLabel('Name', { exact: true })).toBeFocused()
    expect(server.items).toEqual([])
  })

  test('Home shows the main bike and its next service; another main bike changes the Ride button at once', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const honda = bike('Africa Twin', { manufacturer: 'Honda', type: 'adventure', is_main: true })
    const yamaha = bike('MT-07', {
      manufacturer: 'Yamaha',
      type: 'naked',
      created_at: '2026-12-01T10:00:00Z',
    })
    await start(page, 'en', {
      bikes: [honda, yamaha],
      readings: [{ bike_id: honda.id, km: 15600, read_at: new Date().toISOString() }],
      items: [
        serviceItem(honda.id, 'chain', { last_done_km: 15000, interval_km: 1000 }),
        serviceItem(honda.id, 'oil', {
          last_done_km: 10000,
          last_done_on: isoDay(new Date(Date.now() - 100 * 86_400_000)),
          interval_km: 6000,
          interval_months: 12,
        }),
      ],
    })
    await page.goto('/')
    await expect(h1(page)).toHaveText('Hi, Mārtiņš')
    await expect(page.getByRole('link', { name: 'Account and profile' })).toHaveAttribute(
      'href',
      /\/settings\/account$/,
    )
    const card = page.getByRole('link', { name: /Honda Africa Twin/ })
    await expect(card).toContainText('Service soon')
    // The most urgent first: oil (400 km left) before the chain (400 km too, but no date).
    await expect(card).toContainText('Next: Oil · in about 400 km')
    await expect(rideIcon(page)).toHaveAttribute('href', '#i-bike-adventure')

    await card.click()
    await expect(h1(page)).toHaveText('Garage')
    await page.getByRole('button', { name: 'Set as main: Yamaha MT-07' }).click()
    await expect(toastRegion(page)).toHaveText('Yamaha MT-07 is now your main bike.')
    await expect(rideIcon(page)).toHaveAttribute('href', '#i-bike-naked')

    await page.getByRole('link', { name: 'Home' }).click()
    const next = page.getByRole('link', { name: /Yamaha MT-07/ })
    await expect(next).toContainText("Add service reminders to see what's next")
    await expect(next).not.toContainText('All good')

    // Kept on the phone: right at once after a restart, and gone after signing out.
    await page.reload()
    await expect(rideIcon(page)).toHaveAttribute('href', '#i-bike-naked')
    await page.goto('/settings/account')
    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(rideIcon(page)).toHaveAttribute('href', '#i-bike-other')
    expect(await page.evaluate(() => localStorage.getItem('roadkin.mainBike'))).toBeNull()
    expect(errors).toEqual([])
  })

  test('without bikes, Home asks for one and opens the Garage', async ({ page }) => {
    await start(page)
    await page.goto('/')
    await page.getByRole('link', { name: /Add your bike/ }).click()
    await expect(h1(page)).toHaveText('Garage')
    await expect(rideIcon(page)).toHaveAttribute('href', '#i-bike-other')
  })

  test('Privacy › My bikes: only me at first; a pick is saved at once', async ({ page }) => {
    await start(page)
    await page.goto('/settings/privacy')
    await expect(page.getByRole('link', { name: /My bikes/ })).toContainText('Only me')
    await page.getByRole('link', { name: /My bikes/ }).click()
    await expect(h1(page)).toHaveText('My bikes')
    // Since M5 task 3 the choice covers ride-outs too.
    await expect(
      page.getByText(/^This also decides who sees the bike you ride on a ride-out/),
    ).toBeVisible()
    await page.getByRole('radio', { name: /My friends/ }).check({ force: true })
    await expect(toastRegion(page)).toHaveText('Saved.')
    expect(profile.saves).toEqual([{ bikes_visibility: 'kin' }])
  })
})

/**
 * The main bike with one stored photo of this shape (as the app uploads it: re-encoded JPEG),
 * recorded with its size unless it is an older one (F7). The photo's download waits until the
 * test releases it, so the card can be measured before the photo is there.
 */
async function startWithPhoto(
  page: Page,
  lang: string,
  width: number,
  height: number,
  { sized = true } = {},
) {
  const bytes = await storedPhoto(page, width, height)
  const main = bike('Africa Twin', { manufacturer: 'Honda', type: 'adventure', is_main: true })
  const server = await start(page, lang, { bikes: [main] })
  const path = `${RIDER.id}/${main.id}/1765000000000.jpg`
  server.photos.push({
    id: 'photo-1',
    bike_id: main.id,
    path,
    position: 0,
    width: sized ? width : null,
    height: sized ? height : null,
  })
  server.files.set(path, { bytes, contentType: 'image/jpeg' })
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(/\/storage\/v1\/object\/(authenticated\/)?bike-photos\//, async (route) => {
    await held
    await route.fallback()
  })
  await page.goto('/')
  await expect(page.locator('.home-photo')).toBeVisible()
  return { server, release }
}

/** Lets the photo come, and waits until it is shown and decoded. */
async function photoShown(page: Page, release: () => void) {
  release()
  await expect(page.locator('.home-photo__img')).toBeVisible()
  await page.evaluate(() =>
    Promise.all([...document.images].map((image) => image.decode().catch(() => {}))),
  )
}

/** Home's photo box. */
const photoBox = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('.home-photo')!.getBoundingClientRect()
    return { width: box.width, height: box.height }
  })

/** Home's photo box, the photo shown in it, and where the card ends against the tab bar. */
const photoLayout = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('.home-photo')!.getBoundingClientRect()
    const img = document.querySelector<HTMLImageElement>('.home-photo__img')!
    const shown = img.getBoundingClientRect()
    return {
      box: { width: box.width, height: box.height },
      // Shown whole: the photo element is the box, and it is fitted in, never cut.
      whole:
        getComputedStyle(img).objectFit === 'contain' &&
        shown.top >= box.top - 0.5 &&
        shown.bottom <= box.bottom + 0.5 &&
        shown.left >= box.left - 0.5 &&
        shown.right <= box.right + 0.5,
      fill: document.querySelector('.home-photo__fill') !== null,
      cardBottom: document.querySelector('a.home-garage')!.getBoundingClientRect().bottom,
      tabBarTop: document.querySelector('nav')!.getBoundingClientRect().top,
    }
  })

/** How many photos the phone keeps for Home (Cache Storage). */
const keptPhotos = (page: Page) =>
  page.evaluate(async () =>
    (await caches.has('roadkin-home-photo'))
      ? (await (await caches.open('roadkin-home-photo')).keys()).length
      : 0,
  )

// Found task F5: Home shows the main bike's whole photo, never cropped, and the card fits.
// F7: the card has the photo's shape from its first frame, so it is measured once, also before
// the photo is there; no retry (a jump from 16:10 when the card was mounted anew made it flaky).
for (const size of [
  { width: 390, height: 844 },
  { width: 375, height: 667 },
]) {
  test.describe(`Home's main bike photo, whole (${size.width}×${size.height})`, () => {
    test.use({ viewport: size })

    for (const lang of LANGUAGE_CODES) {
      test(`${lang}: a portrait photo shows whole with its blurred fill, and the card stays above the tab bar`, async ({
        page,
      }) => {
        const { release } = await startWithPhoto(page, lang, 900, 1200)
        // Before the photo is there: the card's background, already in the photo's shape.
        await expect(page.locator('.home-photo img')).toHaveCount(0)
        const before = await photoBox(page)
        await photoShown(page, release)
        const layout = await photoLayout(page)
        expect(layout.box).toEqual(before)
        expect(layout.whole).toBe(true)
        expect(layout.fill).toBe(true)
        // The photo's shape, not the 16:10 the box has without one...
        expect(layout.box.height).toBeGreaterThan((layout.box.width * 10) / 16 + 1)
        // ...capped: shorter than the photo's own shape at this width (900:1200).
        expect(layout.box.height).toBeLessThan((layout.box.width * 1200) / 900 - 1)
        expect(layout.cardBottom).toBeLessThanOrEqual(layout.tabBarTop - 12)
      })
    }

    test('a landscape photo takes its own shape', async ({ page }) => {
      const { release } = await startWithPhoto(page, 'en', 1600, 900)
      const before = await photoBox(page)
      expect(Math.abs(before.height - (before.width * 900) / 1600)).toBeLessThan(1.5)
      await photoShown(page, release)
      const layout = await photoLayout(page)
      expect(layout.box).toEqual(before)
      expect(layout.whole).toBe(true)
      expect(layout.cardBottom).toBeLessThanOrEqual(layout.tabBarTop - 12)
    })
  })
}

// F7: Home's bike photo there at once.
test.describe("Home's bike photo there at once (390×844)", () => {
  test('the first time it fades in; the next start shows the card and photo at once, with no request for the photo', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const { release } = await startWithPhoto(page, 'en', 1600, 900)
    await photoShown(page, release)
    // Downloaded now: it fades in over the card's background.
    await expect(page.locator('.home-photo')).toHaveClass(/is-fresh/)
    await expect(page.locator('.home-photo')).toHaveClass(/is-shown/)
    await expect.poll(() => keptPhotos(page)).toBe(1)
    const shape = await photoBox(page)

    // The next start: the Garage's answers wait, and Home doesn't need them.
    const photoRequests: string[] = []
    page.on('request', (request) => {
      if (/bike-photos\//.test(request.url())) photoRequests.push(request.url())
    })
    let answer!: () => void
    const garageHeld = new Promise<void>((resolve) => (answer = resolve))
    await page.route(/\/rest\/v1\/(bikes|rpc\/bike_status)/, async (route) => {
      await garageHeld
      await route.fallback()
    })
    await page.reload()
    const card = page.getByRole('link', { name: /Honda Africa Twin/ })
    await expect(card).toBeVisible()
    await expect(page.locator('.home-photo__img')).toBeVisible()
    await expect(page.locator('.home-photo')).not.toHaveClass(/is-fresh/)
    expect(await photoBox(page)).toEqual(shape)
    // Then the Garage answers, and the card stays as it is.
    answer()
    await expect(card).toContainText("Add service reminders to see what's next")
    await expect(page.locator('.home-photo__img')).toBeVisible()
    expect(photoRequests).toEqual([])
    expect(errors).toEqual([])
  })

  test('an older photo without a stored size is measured once and its size saved', async ({
    page,
  }) => {
    const { server, release } = await startWithPhoto(page, 'en', 1600, 900, { sized: false })
    await photoShown(page, release)
    await expect.poll(() => server.sizeSaves).toEqual([{ id: 'photo-1', width: 1600, height: 900 }])
    // Only here the card takes its shape after the photo has loaded (16:10 until it is measured), and
    // the size is sent before the card is drawn again: so wait for the shape.
    await expect
      .poll(async () => {
        const box = await photoBox(page)
        return Math.abs(box.height - (box.width * 900) / 1600)
      })
      .toBeLessThan(1.5)
  })

  test('signing out removes the kept card and photo from the phone', async ({ page }) => {
    const { release } = await startWithPhoto(page, 'en', 1600, 900)
    await photoShown(page, release)
    await expect.poll(() => keptPhotos(page)).toBe(1)
    expect(await page.evaluate(() => localStorage.getItem('roadkin.homeGarage'))).not.toBeNull()
    await page.goto('/settings/account')
    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(h1(page)).toBeVisible()
    await expect.poll(() => page.evaluate(() => caches.has('roadkin-home-photo'))).toBe(false)
    expect(await page.evaluate(() => localStorage.getItem('roadkin.homeGarage'))).toBeNull()
  })
})

/** Each screen of the Garage, opened with two bikes. */
const STATES: Array<{ name: string; open: (page: Page, server: GarageServer) => Promise<void> }> = [
  { name: 'Garage', open: async (page) => void (await page.goto('/garage')) },
  {
    name: 'Bike',
    open: async (page, server) => void (await page.goto(`/garage/${server.bikes[1].id}`)),
  },
  {
    name: 'Main bike with service items',
    open: async (page, server) => void (await page.goto(`/garage/${server.bikes[0].id}`)),
  },
  { name: 'Add a bike', open: async (page) => void (await page.goto('/garage/new')) },
  {
    name: 'Add service item',
    open: async (page, server) =>
      void (await page.goto(`/garage/${server.bikes[0].id}/service/new`)),
  },
  {
    name: 'Edit service item',
    open: async (page, server) =>
      void (await page.goto(`/garage/${server.bikes[0].id}/service/${server.items[0].id}`)),
  },
  { name: 'Home', open: async (page) => void (await page.goto('/')) },
]

for (const lang of LANGUAGE_CODES) {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 375, height: 667 },
  ]) {
    test(`Garage screens in ${lang} at ${viewport.width}×${viewport.height}: words fit, 44 px targets`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      const errors = collectErrors(page)
      const main = bike('Africa Twin', {
        manufacturer: 'Honda',
        type: 'adventure',
        cc: 1084,
        is_main: true,
      })
      const server = await start(page, lang, {
        bikes: [main, bike('Ténéré 700', { created_at: '2026-12-01T10:00:00Z' })],
        readings: [{ bike_id: main.id, km: 15600, read_at: new Date().toISOString() }],
        items: [
          serviceItem(main.id, 'inspection', {
            last_done_on: isoDay(new Date(Date.now() - 360 * 86_400_000)),
            interval_months: 12,
          }),
          serviceItem(main.id, 'other', {
            name: 'Air filter',
            last_done_km: 4000,
            interval_km: 12000,
          }),
          serviceItem(main.id, 'tyres', { interval_km: 8000 }),
        ],
      })
      for (const state of STATES) {
        await state.open(page, server)
        await expect(h1(page)).toBeVisible()
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
        await page.evaluate(() => document.fonts.ready)
        await expectNoHorizontalOverflow(page)
        await expectWordsFit(page)
        await expectTouchTargets(page)
      }
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      expect(text(lang, 'garage.title')).toBeTruthy()
      expect(errors).toEqual([])
    })
  }
}
