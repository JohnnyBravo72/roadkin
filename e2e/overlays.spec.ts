import { expect, test, type Page } from '@playwright/test'
import {
  currentScreen,
  dragSheetHandle,
  expectOffSheetEntry,
  openSosByHolding,
  sosButton,
  tabBar,
  toastRegion,
} from './helpers'

test.describe('SOS bottom sheet (390×844)', () => {
  test('SOS opens a modal sheet that always shows Call 112', async ({ page }) => {
    await page.goto('/')
    await openSosByHolding(page)

    const sheet = page.getByRole('dialog', { name: 'SOS' })
    await expect(sheet).toBeInViewport()
    await expect(sheet).toBeFocused()
    await expect(sheet.getByRole('link', { name: 'Call 112' })).toHaveAttribute('href', 'tel:112')
    await expect(sheet).toContainText('Life in danger? Call 112 directly.')
    await expect(sheet).toContainText('It never replaces emergency services.')
    // Signed out: friends can't be alerted, and the sheet says what still works.
    await expect(sheet).toContainText('Sign in to send this to your friends.')
    // Everything behind the sheet is inert.
    await expect(page.locator('.sheet-host')).toHaveAttribute('inert', '')
  })

  test('a short drag on the handle snaps back; a long drag closes the sheet', async ({ page }) => {
    await page.goto('/')
    await openSosByHolding(page)
    const sheet = page.locator('.sheet')
    await expect(sheet).toHaveCSS('transform', 'none') // fully open

    await dragSheetHandle(page, 40)
    await expect(sheet).toHaveClass(/is-open/)
    await expect(sheet).toHaveCSS('transform', 'none')

    // While dragging, the sheet follows the pointer.
    await dragSheetHandle(page, 140, { release: false })
    await expect(sheet).toHaveClass(/is-dragging/)
    await expect.poll(() => sheet.evaluate((el) => el.style.transform)).toBe('translateY(140px)')
    await page.mouse.up()

    await expect(sheet).not.toHaveClass(/is-open/)
    await expect(sheet).toHaveAttribute('inert', '')
    await expect(sheet).not.toBeInViewport()
    await expect(page.locator('.sheet-host')).not.toHaveAttribute('inert')
    // Focus goes back to the SOS button.
    await expect(sosButton(page)).toBeFocused()
  })

  test('closes with Escape, the backdrop and the close button', async ({ page }) => {
    await page.goto('/')
    const sheet = page.locator('.sheet')

    await openSosByHolding(page)
    await expect(sheet).toHaveClass(/is-open/)
    await page.keyboard.press('Escape')
    await expect(sheet).not.toHaveClass(/is-open/)
    await expect(sosButton(page)).toBeFocused()

    await openSosByHolding(page)
    await expect(sheet).toHaveCSS('transform', 'none')
    await page.locator('.sheet-backdrop').click({ position: { x: 195, y: 60 } })
    await expect(sheet).not.toHaveClass(/is-open/)

    await openSosByHolding(page)
    await expect(sheet).toHaveCSS('transform', 'none')
    await page.getByRole('dialog', { name: 'SOS' }).getByRole('button', { name: 'Close' }).click()
    await expect(sheet).not.toHaveClass(/is-open/)
  })

  test('closing mid-drag slides the sheet away while the finger is still down', async ({
    page,
  }) => {
    await page.goto('/')
    await openSosByHolding(page)
    const sheet = page.locator('.sheet')
    await expect(sheet).toHaveCSS('transform', 'none')

    await dragSheetHandle(page, 30, { release: false })
    await expect(sheet).toHaveClass(/is-dragging/)
    await page.keyboard.press('Escape')

    await expect(sheet).not.toHaveClass(/is-open/)
    await expect(sheet).not.toHaveClass(/is-dragging/)
    await expect(sheet).not.toBeInViewport()
    await page.mouse.up()
    await expect(sheet).not.toHaveClass(/is-open/)
  })
})

test.describe('Back with a sheet open (390×844)', () => {
  /** Home → Quest, then open the SOS sheet on Quest. */
  async function openSheetOnQuest(page: Page) {
    await page.goto('/')
    await tabBar(page).getByRole('link', { name: 'Quest' }).click()
    await expect(page).toHaveURL('/quest')
    await openSosByHolding(page)
    await expect(page.locator('.sheet')).toHaveCSS('transform', 'none') // fully open
  }

  test('the back button (and Android back gesture) closes the sheet and stays on the screen', async ({
    page,
  }) => {
    await openSheetOnQuest(page)
    const sheet = page.locator('.sheet')

    // page.goBack() is the browser back button; the Android back gesture is the same
    // history step in Chrome and in the installed PWA.
    await page.goBack()

    await expect(sheet).not.toHaveClass(/is-open/)
    await expect(page).toHaveURL('/quest')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quest')
    await expect(page.locator('.sheet-host')).not.toHaveAttribute('inert')
    await expect(sosButton(page)).toBeFocused()

    // The next back leaves the screen as usual, sliding back.
    await page.goBack()
    await expect(page).toHaveURL('/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Home')
    await expect(currentScreen(page)).toHaveAttribute('data-dir', 'back')
  })

  for (const how of ['Escape', 'close button', 'backdrop', 'drag'] as const) {
    test(`closing with ${how} leaves no extra back step`, async ({ page }) => {
      await openSheetOnQuest(page)
      const sheet = page.locator('.sheet')

      if (how === 'Escape') await page.keyboard.press('Escape')
      if (how === 'close button') {
        await page
          .getByRole('dialog', { name: 'SOS' })
          .getByRole('button', { name: 'Close' })
          .click()
      }
      if (how === 'backdrop') {
        await page.locator('.sheet-backdrop').click({ position: { x: 195, y: 60 } })
      }
      if (how === 'drag') await dragSheetHandle(page, 140)

      await expect(sheet).not.toHaveClass(/is-open/)
      await expect(page).toHaveURL('/quest')
      await expectOffSheetEntry(page)

      // One back step leaves Quest: the sheet's history entry is gone.
      await page.goBack()
      await expect(page).toHaveURL('/')
    })
  }

  test('after a reload with the sheet open, one back step still leaves the screen', async ({
    page,
  }) => {
    await openSheetOnQuest(page)
    await page.reload()

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quest')
    await expect(page.locator('.sheet')).not.toHaveClass(/is-open/)
    await expectOffSheetEntry(page)

    await page.goBack()
    await expect(page).toHaveURL('/')
  })

  test('forward after closing does not reopen the sheet or trap Back', async ({ page }) => {
    await openSheetOnQuest(page)
    const sheet = page.locator('.sheet')
    await page.goBack()
    await expect(sheet).not.toHaveClass(/is-open/)
    await expect(page.locator('.sheet__body')).toBeEmpty() // content unmounted after sliding away

    await page.goForward()
    await expect(sheet).not.toHaveClass(/is-open/)
    await expect(page).toHaveURL('/quest')
    await expectOffSheetEntry(page)

    await page.goBack()
    await expect(page).toHaveURL('/')
  })
})

test.describe('toast (390×844)', () => {
  test('appears at the top and disappears after about 2.4 s', async ({ page }) => {
    await page.goto('/settings/language')
    // Measured from before the click: the toast can't hide earlier than 2.4 s after it.
    const clickedAt = Date.now()
    await page.getByRole('button', { name: 'LV Latviešu' }).click()

    const toast = page.locator('.toast')
    await expect(toast).toHaveClass(/is-on/)
    await expect(toastRegion(page)).toHaveText('Valoda: latviešu')
    await expect(toast).toBeInViewport()
    const box = await toast.boundingBox()
    expect(box!.y).toBeLessThan(100) // top of the screen

    await expect(toast).not.toHaveClass(/is-on/, { timeout: 6000 })
    expect(Date.now() - clickedAt).toBeGreaterThanOrEqual(2300)
    // The old message is removed for screen readers too.
    await expect(toastRegion(page)).toHaveText('')
  })
})
