import { expect, test } from '@playwright/test'
import {
  collectErrors,
  expectNothingBehindTabBar,
  expectNoHorizontalOverflow,
  expectSosOnScreen,
  expectTabLabelsFit,
  expectTouchTargets,
  expectUnboundedOnlyLarge,
  expectWordsFit,
  LANGUAGE_CODES,
  openSosByHolding,
  SOS_HOLD_MS,
  sosButton,
  startInLanguage,
  tabBar,
} from './helpers'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { mockPitstop } from './pitstopMock'
import { mockQuestsServer } from './questsMock'

/** Every screen a guest can open (signedInScreens.spec.ts covers the signed-in states). */
const SCREENS = [
  '/',
  '/quest',
  '/ride',
  '/map',
  '/pitstop',
  '/garage',
  '/friends',
  '/progress',
  '/settings',
  '/settings/account',
  '/settings/profile',
  '/settings/password',
  '/settings/delete-account',
  '/settings/privacy',
  '/settings/privacy/profile',
  '/settings/privacy/quests',
  '/settings/privacy/find',
  '/settings/language',
  '/settings/help',
  '/settings/about',
  '/welcome',
  '/sign-in',
]

/** No SOS pill before the rider is in the app (DESIGN.md §4): "Emergency? Call 112" instead. */
const hasSos = (path: string) => path !== '/welcome' && path !== '/sign-in'

// Runs in every language the app ships (one per src/i18n/<code>.json).
for (const lang of LANGUAGE_CODES) {
  test.describe(`every screen at 390×844 (${lang})`, () => {
    // Skip slide/transition timing so hit-testing sees final positions.
    test.use({ reducedMotion: 'reduce' })
    test.beforeEach(async ({ page }) => {
      await startInLanguage(page, lang)
      // Pitstop reads its partners, also for a guest (D32): none here, so only OpenStreetMap places.
      await mockPitstop(page)
      // The Map tab reads its tiles and the quests' checkpoints.
      await fakeOpenFreeMap(page.context())
      await mockQuestsServer(page, [])
    })

    for (const path of SCREENS) {
      test(`${path}: no console errors, no sideways scroll, words fit, 44 px touch targets`, async ({
        page,
      }) => {
        const errors = collectErrors(page)
        await page.goto(path)
        await expect(page.locator('html')).toHaveAttribute('lang', lang)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        // Measure the final layout: text reflows when the web fonts arrive.
        await page.evaluate(() => document.fonts.ready)

        await expectNoHorizontalOverflow(page)
        await expectWordsFit(page)
        await expectTouchTargets(page)
        await expectTabLabelsFit(page)
        await expectUnboundedOnlyLarge(page)
        if (hasSos(path)) await expectSosOnScreen(page)
        expect(errors).toEqual([])
      })
    }

    test('headings never overflow sideways, even before the web fonts load', async ({ page }) => {
      // Every screen in one test: about 20 s alone, more while the whole suite runs.
      test.slow()
      // Fallback fonts may be wider than Unbounded and Onest: simulate a slow or failed font load.
      await page.route('**/*.woff2', (route) => route.abort())
      for (const path of SCREENS) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expectNoHorizontalOverflow(page)
      }
    })

    test('the SOS sheet and its confirm step have 44 px touch targets', async ({ page }) => {
      await page.goto('/')
      await openSosByHolding(page, page.locator('button.sos'))
      await expectTouchTargets(page)
      await expectSosOnScreen(page)

      await page.keyboard.press('Escape')
      await expect(page.locator('.sheet')).not.toHaveClass(/is-open/)
      await page.locator('button.sos').press('Enter')
      await expect(page.locator('.sheet')).toHaveClass(/is-open/)
      await expectTouchTargets(page)
      await expectSosOnScreen(page)
    })
  })
}

test('screenshots for comparison with the prototype', async ({ page }, testInfo) => {
  const shot = (name: string) =>
    page.screenshot({ path: testInfo.outputPath(`${name}.png`), animations: 'disabled' })

  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  await shot('home')

  await tabBar(page).getByRole('link', { name: 'Quest' }).click()
  await expect(page).toHaveURL('/quest')
  await shot('quest')

  // Mid-hold: the ring half full.
  const pill = (await sosButton(page).boundingBox())!
  await page.mouse.move(pill.x + pill.width / 2, pill.y + pill.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(SOS_HOLD_MS / 2)
  await shot('sos-hold')
  await expect(page.locator('.sheet')).toHaveClass(/is-open/, { timeout: SOS_HOLD_MS + 3000 })
  await page.mouse.up()
  await expect(page.locator('.sheet')).toHaveCSS('transform', 'none')
  await shot('sos-sheet')

  await page.keyboard.press('Escape')
  await sosButton(page).press('Enter')
  await expect(page.locator('.sheet')).toHaveCSS('transform', 'none')
  await shot('sos-confirm')

  await page.goto('/sign-in')
  await page.evaluate(() => document.fonts.ready)
  await shot('sign-in')

  await page.goto('/welcome')
  await page.evaluate(() => document.fonts.ready)
  for (const slide of [1, 2, 3]) {
    if (slide > 1) await page.getByRole('button', { name: 'Next' }).click()
    await page.locator('.intro__photo.is-on').evaluate((img: HTMLImageElement) => img.decode())
    await shot(`intro-${slide}`)
  }
})

for (const lang of LANGUAGE_CODES.filter((code) => code !== 'en')) {
  test(`screenshots in ${lang}`, async ({ page }, testInfo) => {
    const shot = (name: string) =>
      page.screenshot({ path: testInfo.outputPath(`${name}.png`), animations: 'disabled' })
    await startInLanguage(page, lang)
    await mockPitstop(page)

    for (const path of ['/welcome', '/sign-in', '/', '/ride', '/pitstop', '/settings']) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await page.evaluate(() => document.fonts.ready)
      await shot(`${path.replace(/\W/g, '') || 'home'}-${lang}`)
    }
  })
}

for (const lang of LANGUAGE_CODES) {
  test.describe(`every screen on a short phone, 375×667 (${lang})`, () => {
    test.use({ reducedMotion: 'reduce', viewport: { width: 375, height: 667 } })
    test.beforeEach(async ({ page }) => {
      await startInLanguage(page, lang)
      // Pitstop reads its partners, also for a guest (D32): none here, so only OpenStreetMap places.
      await mockPitstop(page)
    })

    test('nothing hides behind the tab bar: focused controls and the last one scroll clear of it', async ({
      page,
    }) => {
      test.slow() // every screen in one test, each focusable control on it
      for (const path of SCREENS) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        await expectNothingBehindTabBar(page)
      }
    })

    test('the SOS pill stays whole on screen on every screen and in the SOS sheets', async ({
      page,
    }) => {
      test.slow() // every screen in one test
      for (const path of SCREENS.filter(hasSos)) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        await expectSosOnScreen(page)
      }
      await page.goto('/')
      await openSosByHolding(page, page.locator('button.sos'))
      await expectSosOnScreen(page)
      await page.keyboard.press('Escape')
      await expect(page.locator('.sheet')).not.toHaveClass(/is-open/)
      await page.locator('button.sos').press('Enter')
      await expect(page.locator('.sheet')).toHaveClass(/is-open/)
      await expectSosOnScreen(page)
    })
  })
}
