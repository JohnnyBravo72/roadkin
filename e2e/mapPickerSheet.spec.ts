import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { bike, mockGarageServer } from './garageMock'
import { collectErrors, expectSosOnScreen, LANGUAGE_CODES, startInLanguage, text } from './helpers'
import { mockKinServer } from './kinMock'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { mockProfileServer } from './profileMock'
import { mockRideOutServer } from './rideOutMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * The meeting point picker in its sheet, opened from the ride-out form (M5 task 1, found in use
 * on 13 Dec 2026): "Use this point" and "Pin the middle of the map" sit at the bottom of the
 * sheet, on screen without scrolling at 390×844 and 375×667 in every language, and the map
 * takes the space left. "Show where I am" moves the map, never the pin: a meeting point is a
 * pin the leader puts down, never "my location" (CLAUDE.md, D46).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

// Riga: a made-up phone position.
const PHONE = { latitude: 56.9515, longitude: 24.1133 }

async function openPicker(page: Page, context: BrowserContext, lang: string) {
  await fakeOpenFreeMap(context)
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  await mockKinServer(page, {})
  await mockGarageServer(page, {
    bikes: [bike('Africa Twin', { manufacturer: 'Honda', type: 'adventure', is_main: true })],
  })
  await mockRideOutServer(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  await page.goto('/ride/new')
  await page.getByRole('button', { name: text(lang, 'rideOut.form.pickPoint') }).click()
  const picker = page.locator('.sheet .map-picker')
  await expect(picker.locator('canvas.maplibregl-canvas')).toBeVisible()
  // "Loading the map…" goes once the first picture is drawn (slower in the dev server).
  await expect(picker.getByRole('status')).toHaveCount(0, { timeout: 20_000 })
  await page.evaluate(() => document.fonts.ready)
  return picker
}

/** Whether a button lies wholly inside the viewport, with nothing on top of it. */
const onScreen = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).evaluate((button) => {
    const box = button.getBoundingClientRect()
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    return {
      inside:
        box.top >= 0 &&
        box.left >= 0 &&
        box.bottom <= window.innerHeight &&
        box.right <= window.innerWidth,
      uncovered: hit !== null && button.contains(hit),
      height: box.height,
    }
  })

for (const size of [
  { width: 390, height: 844 },
  { width: 375, height: 667 },
]) {
  test.describe(`the meeting point sheet at ${size.width}×${size.height}`, () => {
    test.use({ viewport: size })

    for (const lang of LANGUAGE_CODES) {
      test(`${lang}: both actions on screen without scrolling; Use waits for a pin`, async ({
        page,
        context,
      }) => {
        const errors = collectErrors(page)
        const picker = await openPicker(page, context, lang)
        const use = text(lang, 'map.picker.use')
        const middle = text(lang, 'map.picker.pinMiddle')

        // Nothing scrolled: the sheet shows its top, and both buttons are on screen.
        expect(await page.locator('.sheet').evaluate((sheet) => sheet.scrollTop)).toBe(0)
        for (const name of [use, middle]) {
          const button = await onScreen(page, name)
          expect(button, name).toMatchObject({ inside: true, uncovered: true })
          expect(button.height).toBeGreaterThanOrEqual(44)
        }
        // The map takes the space left, and it is a usable size.
        const map = (await picker.locator('.map-picker__frame').boundingBox())!
        expect(map.height).toBeGreaterThanOrEqual(140)

        // "Use this point" waits for a pin, and still sits on screen once it is enabled.
        await expect(page.getByRole('button', { name: use, exact: true })).toBeDisabled()
        await page.touchscreen.tap(map.x + map.width * 0.5, map.y + map.height * 0.5)
        await expect(page.getByRole('button', { name: use, exact: true })).toBeEnabled()
        expect(await onScreen(page, use)).toMatchObject({ inside: true, uncovered: true })
        // The full-height sheet never pushes SOS off the top (behind the backdrop, still there).
        await expectSosOnScreen(page)
        expect(errors).toEqual([])
      })
    }
  })
}

test('"Show where I am" never puts the pin down, with location allowed', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(PHONE)
  const picker = await openPicker(page, context, 'en')
  await expect(picker.getByText('No pin yet.')).toBeVisible()

  await picker.getByRole('button', { name: 'Show where I am' }).click()
  // The map eases to the phone's position; give it time to get there.
  await page.waitForTimeout(800)
  await expect(picker.locator('.map-pin')).toHaveCount(0)
  await expect(picker.getByText('No pin yet.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Use this point', exact: true })).toBeDisabled()
})
