import { expect, test, type Page } from '@playwright/test'
import {
  collectErrors,
  currentScreen,
  expectOffSheetEntry,
  LANGUAGE_CODES,
  SOS_HOLD_MS,
  sosButton,
  startInLanguage,
  tabBar,
  toastRegion,
} from './helpers'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { mockPitstop } from './pitstopMock'
import { mockQuestsServer } from './questsMock'

/**
 * The SOS pill (DESIGN.md §4): level with every screen's first row, top right, the same place on
 * every screen of the app; 2-second hold to open SOS, a hint on a quick tap, and a confirm step
 * for keyboard and screen-reader users. Not on the intro or Sign in, before the rider is in the
 * app (Sign in offers "Emergency? Call 112" instead: auth.spec.ts).
 */

/** The screens of the app, where the pill shows. */
const SCREENS = [
  '/',
  '/quest',
  '/ride',
  '/map',
  '/pitstop',
  '/garage',
  '/progress',
  '/friends',
  '/settings',
  '/settings/privacy',
]
const VIEWPORT_WIDTH = 390
const GUTTER = 18
const NOTCH = 47
const HINT = 'Hold to call for help'

type Box = { x: number; y: number; width: number; height: number }
const centreY = (box: Box) => box.y + box.height / 2

/** The pill in any language. */
const sosPill = (page: Page) => page.locator('button.sos')
const sheet = (page: Page) => page.locator('.sheet')

/** Insets the top like an iPhone notch (Android's status bar works the same way). */
async function simulateNotch(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: NOTCH, bottom: 34 } })
}

/** The pill is centred on the screen's 44 px first row, and on Back where the screen has it. */
async function expectLevelWithFirstRow(page: Page, label: string) {
  const pill = (await sosPill(page).boundingBox())!
  const row = (await page.locator('.screen .first-row').boundingBox())!
  expect(row.height, label).toBeCloseTo(44, 0)
  expect(Math.abs(centreY(pill) - centreY(row)), label).toBeLessThanOrEqual(0.5)
  const back = page.locator('.screen .first-row > .iconbtn')
  if (await back.count()) {
    const box = (await back.boundingBox())!
    expect(Math.abs(centreY(pill) - centreY(box)), label).toBeLessThanOrEqual(0.5)
  }
}

/** Text and controls of the current screen that overlap the pill (there should be none). */
function thingsUnderPill(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const pill = document.querySelector('.sos')!.getBoundingClientRect()
    const overlaps = (r: DOMRect) =>
      r.width > 0 &&
      r.height > 0 &&
      r.right > pill.left &&
      r.left < pill.right &&
      r.bottom > pill.top &&
      r.top < pill.bottom
    const screen = document.querySelector('.screen')!
    const hits: string[] = []
    const walker = document.createTreeWalker(screen, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim()
      if (!text) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      if ([...range.getClientRects()].some(overlaps)) hits.push(`text "${text}"`)
    }
    for (const el of screen.querySelectorAll<HTMLElement>('button, a[href], .lang')) {
      if (overlaps(el.getBoundingClientRect())) {
        hits.push(
          `${el.tagName.toLowerCase()} "${el.getAttribute('aria-label') ?? el.textContent}"`,
        )
      }
    }
    return hits
  })
}

/** A tap anywhere on the pill (centre and near each corner) lands on it: nothing covers it. */
function pillIsOnTop(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const pill = document.querySelector('.sos')!
    const r = pill.getBoundingClientRect()
    const points = [
      [r.left + r.width / 2, r.top + r.height / 2],
      [r.left + 8, r.top + 8],
      [r.right - 8, r.top + 8],
      [r.left + 8, r.bottom - 8],
      [r.right - 8, r.bottom - 8],
    ]
    return points.every(([x, y]) => {
      const hit = document.elementFromPoint(x, y)
      return hit !== null && pill.contains(hit)
    })
  })
}

/** Class of whatever a tap at (x, y) would hit. */
const topElementAt = (page: Page, x: number, y: number) =>
  page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.getAttribute('class') ?? null, [
    x,
    y,
  ] as const)

/** Makes the current screen tall enough to scroll, then scrolls it. */
async function makeTallAndScroll(page: Page, top: number) {
  await currentScreen(page).evaluate((el, top) => {
    ;(el.firstElementChild as HTMLElement).style.minHeight = '3000px'
    el.scrollTop = top
  }, top)
}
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

for (const lang of LANGUAGE_CODES) {
  for (const notch of [false, true]) {
    const variant = `${lang}${notch ? ', 47 px notch' : ''}`

    test.describe(`SOS pill in the first row (390×844, ${variant})`, () => {
      // Final positions only: no slide or fade while measuring.
      test.use({ reducedMotion: 'reduce' })
      test.beforeEach(async ({ page }) => {
        await startInLanguage(page, lang)
        // Pitstop reads its partners, also for a guest (D32).
        await mockPitstop(page)
        // The Map tab reads its tiles and the quests' checkpoints.
        await fakeOpenFreeMap(page.context())
        await mockQuestsServer(page, [])
        if (notch) await simulateNotch(page)
      })

      test('level with every first row, top right, in the same place; nothing runs under it', async ({
        page,
      }) => {
        // Ten page loads in one test: 2–3 s each while other tests run, so 30 s was too short
        // (28 Dec 2026: time ran out on the tenth screen, every check before it had passed).
        test.slow()
        const errors = collectErrors(page)
        let first: Box | null = null

        for (const path of SCREENS) {
          await page.goto(path)
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
          await page.evaluate(() => document.fonts.ready)

          // Compact: 64 × 44, red, just "SOS".
          const pill = (await sosPill(page).boundingBox())!
          expect(pill.width, path).toBeCloseTo(64, 0)
          expect(pill.height, path).toBeCloseTo(44, 0)
          await expect(sosPill(page)).toHaveText('SOS')
          await expect(sosPill(page).locator('.i')).toHaveCount(0)

          // Top right with the 18 px margin, clear of the notch, the same on every screen.
          expect(VIEWPORT_WIDTH - (pill.x + pill.width), path).toBeCloseTo(GUTTER, 0)
          if (notch) expect(pill.y, path).toBeGreaterThanOrEqual(NOTCH)
          first ??= pill
          expect(pill, path).toEqual(first)

          await expectLevelWithFirstRow(page, path)
          expect(await thingsUnderPill(page), path).toEqual([])
          // Online, the offline bar takes no room, notch or not.
          expect((await page.locator('.offline-bar').boundingBox())?.height ?? 0, path).toBe(0)
        }
        expect(errors).toEqual([])
      })

      test('offline: the bar takes the top; the pill moves down with the first row, never covered', async ({
        page,
        context,
      }) => {
        // Every screen in one test, offline and back: about 20–25 s alone, more in the full suite.
        test.slow()
        for (const path of SCREENS) {
          await page.goto(path)
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
          await page.evaluate(() => document.fonts.ready)
          const online = (await sosPill(page).boundingBox())!

          await context.setOffline(true)
          await expect(page.locator('.offline-bar')).not.toBeEmpty()
          // The bar covers the status-bar area plus 30 px. (Right after a page load, Chromium's
          // simulated notch can take a frame to reach layout: wait for the bar to settle.)
          await expect
            .poll(async () => (await page.locator('.offline-bar').boundingBox())?.height, {
              message: path,
            })
            .toBe((notch ? NOTCH : 0) + 30)
          const bar = (await page.locator('.offline-bar').boundingBox())!
          const pill = (await sosPill(page).boundingBox())!
          expect(bar.y, path).toBe(0)
          // ...and the pill moves down with the screen: 28 px below the bar (the screen's top
          // gap plus 14 px), staying level with the first row.
          expect(pill.y, path).toBe(bar.y + bar.height + 28)
          expect(pill.y, path).toBeGreaterThan(online.y)
          await expectLevelWithFirstRow(page, path)
          // Never covered: below the bar, and on top wherever it is hit.
          expect(pill.y, path).toBeGreaterThanOrEqual(bar.y + bar.height)
          expect(await pillIsOnTop(page), path).toBe(true)

          // Back online: the bar goes and the pill returns to its place.
          await context.setOffline(false)
          await expect(page.locator('.offline-bar')).toBeEmpty()
          await expect.poll(() => sosPill(page).boundingBox(), { message: path }).toEqual(online)
        }
      })
    })
  }
}

test.describe('no SOS pill before the rider is in the app (390×844)', () => {
  test.use({ reducedMotion: 'reduce' })

  for (const path of ['/welcome', '/sign-in']) {
    test(`${path}: no pill; the language switch takes the right end of the first row`, async ({
      page,
    }) => {
      const errors = collectErrors(page)
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(sosPill(page)).toHaveCount(0)
      // No space kept for a pill: the language switch ends at the 18 px margin.
      const languages = (await page.getByRole('group', { name: 'Language' }).boundingBox())!
      expect(VIEWPORT_WIDTH - (languages.x + languages.width)).toBeCloseTo(GUTTER, 0)
      expect(errors).toEqual([])
    })
  }
})

test.describe('SOS pill while scrolling (390×844)', () => {
  test.use({ reducedMotion: 'reduce' })

  test('stays put; a night strip shows behind it while the screen is scrolled', async ({
    page,
  }) => {
    await page.goto('/garage')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Garage')
    const scrim = page.locator('.top-scrim')
    const pill = (await sosButton(page).boundingBox())!
    await expect(scrim).not.toHaveClass(/is-on/)

    await makeTallAndScroll(page, 150)
    await expect(scrim).toHaveClass(/is-on/)
    await expect(scrim).toHaveCSS('opacity', '1')
    expect(await sosButton(page).boundingBox()).toEqual(pill)
    // Beside the pill and above it, only the strip shows: no text through it.
    const y = pill.y + pill.height / 2
    expect(await topElementAt(page, 40, y)).toBe('top-scrim is-on')
    expect(await topElementAt(page, 200, 4)).toBe('top-scrim is-on')
    expect(await pillIsOnTop(page)).toBe(true)

    // Back at the top: gone.
    await currentScreen(page).evaluate((el) => (el.scrollTop = 0))
    await expect(scrim).not.toHaveClass(/is-on/)
    await expect(scrim).toHaveCSS('opacity', '0')

    // A new screen starts at the top: no strip.
    await makeTallAndScroll(page, 150)
    await expect(scrim).toHaveClass(/is-on/)
    await tabBar(page).getByRole('link', { name: 'Map' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Map')
    await expect(scrim).not.toHaveClass(/is-on/)

    // Tapping the current tab scrolls up: the strip goes too.
    await makeTallAndScroll(page, 150)
    await expect(scrim).toHaveClass(/is-on/)
    await tabBar(page).getByRole('link', { name: 'Map' }).click()
    await expect(scrim).not.toHaveClass(/is-on/)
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
    // The hint settles just below the first row, so it never covers the pill.
    const pill = (await sosButton(page).boundingBox())!
    await expect
      .poll(async () => (await page.locator('.toast').boundingBox())!.y)
      .toBeGreaterThanOrEqual(pill.y + pill.height)
    expect(await pillIsOnTop(page)).toBe(true)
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
  test('SOS opens again straight after closing (no waiting for history)', async ({ page }) => {
    await page.goto('/')
    await sosButton(page).focus()

    // Escape then Enter (and Enter then Escape) as fast as possible, five times. The reopen
    // must neither be undone by the close's step back off the sheet's history entry nor wiped
    // by its slide-out, and a sheet answers Escape from the moment it shows.
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Enter')
      await expect(sheet(page)).toHaveClass(/is-open/)
      await page.keyboard.press('Escape')
      await page.keyboard.press('Enter')
      await expect(sheet(page), `round ${i + 1}`).toHaveClass(/is-open/)
      await expect(page.getByRole('dialog', { name: 'Open SOS?' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(sheet(page)).not.toHaveClass(/is-open/)
      await expectOffSheetEntry(page)
    }

    // No sheet entries left behind Home: one Back step leaves the app, as before.
    await expect(page).toHaveURL('/')
    await page.goBack()
    expect(page.url()).toBe('about:blank')
  })

  test('Enter asks to confirm, Enter again opens SOS, Escape returns to the pill', async ({
    page,
  }) => {
    await page.goto('/')
    // SOS is the first stop for the keyboard (once the app has rendered).
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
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
