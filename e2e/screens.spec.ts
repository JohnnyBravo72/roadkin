import { expect, test } from '@playwright/test'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  sosButton,
  tabBar,
} from './helpers'

const SCREENS = [
  '/',
  '/quest',
  '/ride-out',
  '/map',
  '/adventure',
  '/weather',
  '/garage',
  '/sign-in',
]

test.describe('every screen at 390×844', () => {
  // Skip slide/transition timing so hit-testing sees final positions.
  test.use({ reducedMotion: 'reduce' })

  for (const path of SCREENS) {
    test(`${path}: no console errors, no sideways scroll, 44 px touch targets`, async ({
      page,
    }) => {
      const errors = collectErrors(page)
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      // Measure the final layout: text reflows when the web fonts arrive.
      await page.evaluate(() => document.fonts.ready)

      await expectNoHorizontalOverflow(page)
      await expectTouchTargets(page)
      expect(errors).toEqual([])
    })
  }

  test('headings never overflow sideways, even before the web fonts load', async ({ page }) => {
    // Fallback fonts are wider than Big Shoulders Display: simulate a slow or failed font load.
    await page.route('**/*.woff2', (route) => route.abort())
    for (const path of SCREENS) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectNoHorizontalOverflow(page)
    }
  })

  test('the open SOS sheet has 44 px touch targets', async ({ page }) => {
    await page.goto('/')
    await sosButton(page).click()
    await expect(page.locator('.sheet')).toHaveClass(/is-open/)
    await expectTouchTargets(page)
  })
})

test('screenshots for comparison with the prototype', async ({ page }, testInfo) => {
  const shot = (name: string) =>
    page.screenshot({ path: testInfo.outputPath(`${name}.png`), animations: 'disabled' })

  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  await shot('home')

  await tabBar(page).getByRole('link', { name: 'Quest' }).click()
  await expect(page).toHaveURL('/quest')
  await shot('quest')

  await sosButton(page).click()
  await expect(page.locator('.sheet')).toHaveCSS('transform', 'none')
  await shot('sos-sheet')

  await page.goto('/sign-in')
  await page.evaluate(() => document.fonts.ready)
  await shot('sign-in')
})
