import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { bike, mockGarageServer, type GarageServer } from './garageMock'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
  toastRegion,
} from './helpers'
import { kinRow, ELINA, mockKinServer } from './kinMock'
import { expectNoMetadata, inspect, phonePhoto } from './phonePhoto'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * The Garage (M4.3a, RK-165…RK-167, RK-220): adding and editing bikes, the main bike, photos
 * (re-encoded on the phone: at most 1600 px, no EXIF or GPS) and the odometer, at 390×844 and
 * on a small phone in every language. A fake Supabase answers (garageMock.ts).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const h1 = (page: Page) => page.getByRole('heading', { level: 1 })

async function start(page: Page, lang = 'en', seed?: Parameters<typeof mockGarageServer>[1]) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page)
  await mockKinServer(page, { kin: [kinRow(ELINA)] })
  const server = await mockGarageServer(page, seed)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return server
}

async function addBike(
  page: Page,
  fields: { maker?: string; model: string; type?: string; cc?: string; km?: string },
) {
  await page.getByRole('link', { name: 'Add bike' }).click()
  await expect(h1(page)).toHaveText('Add a bike')
  if (fields.maker) await page.getByLabel('Manufacturer').fill(fields.maker)
  await page.getByLabel('Model').fill(fields.model)
  if (fields.type) await page.getByRole('radio', { name: fields.type }).check({ force: true })
  if (fields.cc) await page.getByLabel('Engine size').fill(fields.cc)
  if (fields.km) await page.getByLabel('Odometer now').fill(fields.km)
  await page.getByRole('button', { name: 'Save bike' }).click()
}

test.describe('Garage (390×844)', () => {
  test('a rider adds a first bike: it is Main, with its odometer', async ({ page }) => {
    const errors = collectErrors(page)
    const server = await start(page)
    await page.goto('/garage')
    await expect(page.getByText('No bikes yet. Add the one you ride.')).toBeVisible()

    await addBike(page, {
      maker: ' Honda ',
      model: 'Africa Twin',
      type: 'Adventure',
      cc: '1084',
      km: '12 480',
    })
    await expect(toastRegion(page)).toHaveText('Bike added.')
    await expect(h1(page)).toHaveText('Honda Africa Twin')
    await expect(page.getByText('Adventure · 1,084 cc · 12,480 km')).toBeVisible()
    await expect(page.locator('.main-pill')).toHaveText('Main')
    expect(server.bikes).toMatchObject([
      { manufacturer: 'Honda', model: 'Africa Twin', type: 'adventure', cc: 1084, is_main: true },
    ])
    expect(server.readings.map((r) => r.km)).toEqual([12480])

    // Back goes to the Garage, not to the form.
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(h1(page)).toHaveText('Garage')
    expect(errors).toEqual([])
  })

  test('the form says what is wrong before anything is saved', async ({ page }) => {
    const server = await start(page)
    await page.goto('/garage/new')
    await page.getByLabel('Engine size').fill('20')
    await page.getByRole('button', { name: 'Save bike' }).click()
    await expect(page.getByRole('alert')).toHaveText('Enter the model, up to 80 characters.')
    await expect(page.getByLabel('Model')).toBeFocused()
    await page.getByLabel('Model').fill('Vespa')
    await page.getByRole('button', { name: 'Save bike' }).click()
    await expect(page.getByRole('alert')).toHaveText(
      'Enter an engine size from 49 to 3000 cc, or leave it empty.',
    )
    expect(server.bikes).toEqual([])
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
    await page.getByRole('button', { name: 'Set Yamaha MT-07 as your main bike' }).click()
    await expect(toastRegion(page)).toHaveText('Yamaha MT-07 is now your main bike.')
    await expect(page.locator('.bike-row').first()).toContainText('Yamaha MT-07')
    await expect(page.locator('.bike-row').first().locator('.main-pill')).toBeVisible()
    expect(server.bikes.filter((b) => b.is_main).map((b) => b.model)).toEqual(['MT-07'])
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
    expect(server.photos).toMatchObject([{ bike_id: id, path, position: 0 }])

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

/** Each screen of the Garage, opened with two bikes. */
const STATES: Array<{ name: string; open: (page: Page, server: GarageServer) => Promise<void> }> = [
  { name: 'Garage', open: async (page) => void (await page.goto('/garage')) },
  {
    name: 'Bike',
    open: async (page, server) => void (await page.goto(`/garage/${server.bikes[1].id}`)),
  },
  { name: 'Add a bike', open: async (page) => void (await page.goto('/garage/new')) },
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
      const server = await start(page, lang, {
        bikes: [
          bike('Africa Twin', {
            manufacturer: 'Honda',
            type: 'adventure',
            cc: 1084,
            is_main: true,
          }),
          bike('Ténéré 700', { created_at: '2026-12-01T10:00:00Z' }),
        ],
        readings: [],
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
