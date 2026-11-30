import { expect, test, type Page } from '@playwright/test'
import {
  collectErrors,
  expectOffSheetEntry,
  SOS_HOLD_MS,
  sosButton,
  tabBar,
  toastRegion,
} from './helpers'

/**
 * The SOS pill in the top bar (DESIGN.md §4): the same place on every screen, 2-second hold to
 * open SOS, a hint on a quick tap, and a confirm step for keyboard and screen-reader users.
 */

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
const VIEWPORT_WIDTH = 390
const GUTTER = 18
const TOPBAR_H = 56
const HINT = 'Hold to call for help'

const sheet = (page: Page) => page.locator('.sheet')
const ringOffset = (page: Page) =>
  page
    .locator('.sos__ring-fill')
    .evaluate((el) => Number((el as SVGElement).style.strokeDashoffset))

/** Records navigator.vibrate calls (Chrome on a desktop can't vibrate anyway). */
async function recordVibrations(page: Page) {
  await page.addInitScript(() => {
    const calls: unknown[] = []
    Object.defineProperty(window, '__vibrations', { value: calls })
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: (pattern: unknown) => {
        calls.push(pattern)
        return true
      },
    })
  })
}
const vibrations = (page: Page) =>
  page.evaluate(() => (window as unknown as { __vibrations: unknown[] }).__vibrations)

async function pillCentre(page: Page) {
  const box = (await sosButton(page).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test.describe('SOS pill in the top bar (390×844)', () => {
  test('sits top right, at least 44 px tall, in the same place on every screen', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    let first: { x: number; y: number; width: number; height: number } | null = null

    for (const path of SCREENS) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const box = (await sosButton(page).boundingBox())!
      expect(box.height, path).toBeGreaterThanOrEqual(44)
      expect(VIEWPORT_WIDTH - (box.x + box.width), path).toBeCloseTo(GUTTER, 0)
      expect(box.y + box.height, path).toBeLessThanOrEqual(TOPBAR_H)
      first ??= box
      expect(box, path).toEqual(first)
      await expect(sosButton(page)).toHaveText('SOS')

      // The screen starts below the top bar: nothing scrolls under it.
      const main = (await page.locator('.shell-main').boundingBox())!
      expect(main.y, path).toBe(TOPBAR_H)
    }
    expect(errors).toEqual([])
  })

  test('clears the iPhone notch / Android status bar', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34 } })
    await page.goto('/')

    const topBar = (await page.locator('.topbar').boundingBox())!
    const pill = (await sosButton(page).boundingBox())!
    expect(topBar.y).toBe(0)
    expect(topBar.height).toBe(47 + TOPBAR_H)
    expect(pill.y).toBeGreaterThanOrEqual(47)
    expect(pill.y + pill.height).toBeLessThanOrEqual(topBar.height)
    expect((await page.locator('.shell-main').boundingBox())!.y).toBe(47 + TOPBAR_H)
  })

  test('the tab bar uses the full width', async ({ page }) => {
    await page.goto('/')
    const bar = (await tabBar(page).boundingBox())!
    expect(bar.x).toBe(12)
    expect(VIEWPORT_WIDTH - (bar.x + bar.width)).toBe(12)
  })
})

test.describe('holding SOS (390×844)', () => {
  test('a 2-second hold fills the ring, ticks and opens SOS; letting go keeps it open', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    await recordVibrations(page)
    await page.goto('/')
    const { x, y } = await pillCentre(page)

    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.waitForTimeout(SOS_HOLD_MS / 2)
    // Halfway: the ring is partly full and nothing has opened yet.
    await expect(sosButton(page)).toHaveClass(/is-holding/)
    const halfway = await ringOffset(page)
    expect(halfway).toBeGreaterThan(20)
    expect(halfway).toBeLessThan(80)
    await expect(sheet(page)).not.toHaveClass(/is-open/)
    expect(await vibrations(page)).toEqual([])

    await expect(sheet(page)).toHaveClass(/is-open/, { timeout: SOS_HOLD_MS + 2000 })
    expect(await vibrations(page)).toEqual([30])
    await page.mouse.up()

    const dialog = page.getByRole('dialog', { name: 'SOS', exact: true })
    await expect(dialog).toBeFocused()
    await expect(dialog.getByRole('link', { name: 'Call 112' })).toHaveAttribute('href', 'tel:112')
    await page.waitForTimeout(400)
    await expect(sheet(page)).toHaveClass(/is-open/)
    expect(errors).toEqual([])
  })

  test('with a finger: holding opens SOS without a context menu; lifting keeps it open', async ({
    page,
  }) => {
    await recordVibrations(page)
    await page.goto('/')
    const { x, y } = await pillCentre(page)
    const menus = await page.evaluateHandle(() => {
      const seen = { count: 0 }
      document.addEventListener('contextmenu', (e) => {
        if (!e.defaultPrevented) seen.count += 1
      })
      return seen
    })
    const cdp = await page.context().newCDPSession(page)

    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await expect(sheet(page)).toHaveClass(/is-open/, { timeout: SOS_HOLD_MS + 2000 })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })

    await page.waitForTimeout(400)
    await expect(page.getByRole('dialog', { name: 'SOS', exact: true })).toHaveClass(/is-open/)
    expect(await menus.evaluate((seen) => seen.count)).toBe(0)
  })

  test('a quick tap only shows the hint: no sheet, no history entry', async ({ page }) => {
    await page.goto('/')
    const length = await page.evaluate(() => history.length)
    const { x, y } = await pillCentre(page)

    await page.touchscreen.tap(x, y)

    await expect(toastRegion(page)).toHaveText(HINT)
    // The hint slides out from under the top bar and settles below it, clear of the pill.
    await expect
      .poll(async () => (await page.locator('.toast').boundingBox())!.y)
      .toBeGreaterThanOrEqual(TOPBAR_H)
    await page.waitForTimeout(SOS_HOLD_MS)
    await expect(sheet(page)).not.toHaveClass(/is-open/)
    expect(await page.evaluate(() => history.length)).toBe(length)
  })

  test('tapping again while the hint shows opens the confirm step', async ({ page }) => {
    await page.goto('/')
    await sosButton(page).click()
    await expect(toastRegion(page)).toHaveText(HINT)
    await sosButton(page).click()

    const dialog = page.getByRole('dialog', { name: 'Open SOS?' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Open SOS' }).click()
    await expect(
      page
        .getByRole('dialog', { name: 'SOS', exact: true })
        .getByRole('link', { name: 'Call 112' }),
    ).toBeVisible()
  })

  test('sliding off the pill cancels quietly', async ({ page }) => {
    await page.goto('/')
    const { x, y } = await pillCentre(page)

    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.waitForTimeout(500)
    await page.mouse.move(x - 120, y + 120, { steps: 5 })
    await expect(sosButton(page)).not.toHaveClass(/is-holding/)
    await page.waitForTimeout(SOS_HOLD_MS)
    await page.mouse.up()

    await expect(sheet(page)).not.toHaveClass(/is-open/)
    await expect(toastRegion(page)).toHaveText('')
  })
})

test.describe('SOS without holding: keyboard and screen readers (390×844)', () => {
  test('Enter asks to confirm, Enter again opens SOS, Escape returns to the pill', async ({
    page,
  }) => {
    await page.goto('/')
    // SOS is the first stop for the keyboard.
    await page.keyboard.press('Tab')
    await expect(sosButton(page)).toBeFocused()

    await page.keyboard.press('Enter')
    const confirm = page.getByRole('dialog', { name: 'Open SOS?' })
    await expect(confirm).toBeVisible()
    await expect(confirm).toContainText('This opens SOS, where you can also call 112.')
    await expect(confirm.getByRole('button', { name: 'Open SOS' })).toBeFocused()

    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'SOS', exact: true })
    await expect(dialog.getByRole('link', { name: 'Call 112' })).toBeVisible()
    await expect(dialog).toBeFocused()

    await page.keyboard.press('Escape')
    await expect(sheet(page)).not.toHaveClass(/is-open/)
    await expect(sosButton(page)).toBeFocused()
    // Confirm and SOS shared one history entry, and closing removed it.
    await expectOffSheetEntry(page)
  })

  test('Space asks to confirm too; Cancel closes and returns to the pill', async ({ page }) => {
    await page.goto('/')
    await sosButton(page).press('Space')
    const confirm = page.getByRole('dialog', { name: 'Open SOS?' })
    await expect(confirm).toBeVisible()

    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await expect(sheet(page)).not.toHaveClass(/is-open/)
    await expect(sosButton(page)).toBeFocused()
    await expectOffSheetEntry(page)
  })

  test('a held-down Enter key does not run through the confirm step', async ({ page }) => {
    await page.goto('/')
    await sosButton(page).focus()
    await page.keyboard.down('Enter')
    const confirm = page.getByRole('dialog', { name: 'Open SOS?' })
    await expect(confirm.getByRole('button', { name: 'Open SOS' })).toBeFocused()

    // Key repeats while Enter stays down.
    for (let i = 0; i < 3; i++) await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')

    await page.waitForTimeout(300)
    await expect(confirm).toBeVisible()
    await expect(page.getByRole('dialog', { name: 'SOS', exact: true })).toHaveCount(0)
    await expect(confirm.getByRole('link', { name: 'Call 112' })).toHaveCount(0)
  })

  test("a screen reader's activation (a click without a press) gets the confirm step", async ({
    page,
  }) => {
    await page.goto('/')
    await sosButton(page).dispatchEvent('click')
    await expect(page.getByRole('dialog', { name: 'Open SOS?' })).toBeVisible()
    await expect(toastRegion(page)).toHaveText('')
  })
})
