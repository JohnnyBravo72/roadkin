import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  currentScreen,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  LANGUAGE_CODES,
  sosButton,
  startInLanguage,
  tabBar,
} from './helpers'
import { mockSupabaseAuth } from './supabaseMock'

/**
 * The intro on first launch (RK-029). These tests start like a brand-new device: no account,
 * no guest choice, intro not seen. Layout, touch targets and every language: screens.spec.ts.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const title = (page: Page) => page.getByRole('heading', { level: 1 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

/** A real finger swipe across the photo (negative dx: to the left). */
async function swipe(page: Page, dx: number) {
  const cdp = await page.context().newCDPSession(page)
  const at = (x: number) => [{ x, y: 380 }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(200) })
  for (let step = 1; step <= 6; step++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: at(200 + (dx * step) / 6),
    })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

test.beforeEach(async ({ page }) => {
  await mockSupabaseAuth(page)
})

test.describe('first launch (390×844)', () => {
  test('opens the intro; Next, Next, Get started lead to Sign in, and the intro never shows again', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    await page.goto('/')
    await expect(page).toHaveURL('/welcome')
    await expect(title(page)).toHaveText('Ride together')
    // No tab bar yet; SOS is there from the very first screen.
    await expect(tabBar(page)).not.toBeInViewport()
    await expect(sosButton(page)).toBeVisible()

    await button(page, 'Next').click()
    await expect(title(page)).toHaveText('Turn rides into quests')
    await button(page, 'Next').click()
    await expect(title(page)).toHaveText('Ride prepared')
    await expect(page.getByText('Hold SOS for 2 seconds to reach Call 112 fast.')).toBeVisible()
    await expect(button(page, 'Skip')).toHaveCount(0)

    await button(page, 'Get started').click()
    await expect(page).toHaveURL('/sign-in')
    await expect(title(page)).toHaveText(/Find your road/)
    expect(await page.evaluate((key) => localStorage.getItem(key), INTRO_SEEN_STORAGE_KEY)).toBe(
      '1',
    )

    // Sign in replaced the intro: Back leaves the app instead of returning to it.
    await page.goBack()
    expect(page.url()).toBe('about:blank')

    await page.goto('/')
    await expect(page).toHaveURL('/sign-in')
    expect(errors).toEqual([])
  })

  test('Skip goes straight to Sign in', async ({ page }) => {
    await page.goto('/')
    await expect(title(page)).toHaveText('Ride together')
    await button(page, 'Skip').click()
    await expect(page).toHaveURL('/sign-in')

    await page.reload()
    await expect(page).toHaveURL('/sign-in')
  })

  test('a finger swipe changes the slide both ways; the dots go straight to one', async ({
    page,
  }) => {
    await page.goto('/welcome')
    await expect(title(page)).toHaveText('Ride together')

    await swipe(page, -150)
    await expect(title(page)).toHaveText('Turn rides into quests')
    await swipe(page, 150)
    await expect(title(page)).toHaveText('Ride together')

    await button(page, 'Step 3 of 3').click()
    await expect(title(page)).toHaveText('Ride prepared')
    await expect(button(page, 'Step 3 of 3')).toHaveAttribute('aria-current', 'step')
  })

  test('a link to a screen opens it directly, even on first launch', async ({ page }) => {
    await page.goto('/quest')
    await expect(title(page)).toHaveText('Quest')
  })
})

// Every slide, not only the first (screens.spec.ts checks that one): the longest headings are
// on slides 2 and 3.
for (const lang of LANGUAGE_CODES) {
  test(`every slide fits at 390×844 without scrolling, with 44 px touch targets (${lang})`, async ({
    page,
  }) => {
    await startInLanguage(page, lang)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/welcome')
    await page.evaluate(() => document.fonts.ready)
    const dots = page.locator('.intro__dot')
    await expect(dots).toHaveCount(3)

    for (let slide = 0; slide < 3; slide++) {
      await dots.nth(slide).click()
      await expect(dots.nth(slide)).toHaveAttribute('aria-current', 'step')
      const label = `${lang} slide ${slide + 1}`
      await expectNoHorizontalOverflow(page)
      const overflowY = await currentScreen(page).evaluate(
        (el) => el.scrollHeight - el.clientHeight,
      )
      expect(overflowY, label).toBeLessThanOrEqual(0)
      await expectTouchTargets(page)
    }
  })
}
