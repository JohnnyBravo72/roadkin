import { expect, test } from '@playwright/test'
import { dragSheetHandle, sosButton, tabBar } from './helpers'

test.describe('SOS bottom sheet (390×844)', () => {
  test('SOS opens a modal sheet that always shows Call 112', async ({ page }) => {
    await page.goto('/')
    await sosButton(page).click()

    const sheet = page.getByRole('dialog', { name: 'SOS' })
    await expect(sheet).toBeInViewport()
    await expect(sheet).toBeFocused()
    await expect(sheet.getByRole('link', { name: 'Call 112' })).toHaveAttribute('href', 'tel:112')
    await expect(sheet).toContainText('Life in danger? Call 112 directly.')
    await expect(sheet).toContainText('It never replaces emergency services.')
    await expect(sheet).toContainText('does not alert anyone')
    // Everything behind the sheet is inert.
    await expect(page.locator('.sheet-host')).toHaveAttribute('inert', '')
  })

  test('a short drag on the handle snaps back; a long drag closes the sheet', async ({ page }) => {
    await page.goto('/')
    await sosButton(page).click()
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

    await sosButton(page).click()
    await expect(sheet).toHaveClass(/is-open/)
    await page.keyboard.press('Escape')
    await expect(sheet).not.toHaveClass(/is-open/)
    await expect(sosButton(page)).toBeFocused()

    await sosButton(page).click()
    await expect(sheet).toHaveCSS('transform', 'none')
    await page.locator('.sheet-backdrop').click({ position: { x: 195, y: 60 } })
    await expect(sheet).not.toHaveClass(/is-open/)

    await sosButton(page).click()
    await expect(sheet).toHaveCSS('transform', 'none')
    await page.getByRole('dialog', { name: 'SOS' }).getByRole('button', { name: 'Close' }).click()
    await expect(sheet).not.toHaveClass(/is-open/)
  })

  test('closing mid-drag slides the sheet away while the finger is still down', async ({
    page,
  }) => {
    await page.goto('/')
    await sosButton(page).click()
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

  test('leaving the screen closes the sheet', async ({ page }) => {
    await page.goto('/')
    await tabBar(page).getByRole('link', { name: 'Quest' }).click()
    await expect(page).toHaveURL('/quest')
    await sosButton(page).click()
    await expect(page.locator('.sheet')).toHaveClass(/is-open/)

    await page.goBack()
    await expect(page).toHaveURL('/')
    await expect(page.locator('.sheet')).not.toHaveClass(/is-open/)
    await expect(page.locator('.sheet-host')).not.toHaveAttribute('inert')
  })
})

test.describe('toast (390×844)', () => {
  test('appears at the top and disappears after about 2.4 s', async ({ page }) => {
    await page.goto('/')
    // Measured from before the click: the toast can't hide earlier than 2.4 s after it.
    const clickedAt = Date.now()
    await page.getByRole('button', { name: 'Show a toast' }).click()

    const toast = page.locator('.toast')
    await expect(toast).toHaveClass(/is-on/)
    await expect(page.getByRole('status')).toHaveText('Toasts appear here for 2.4 seconds.')
    await expect(toast).toBeInViewport()
    const box = await toast.boundingBox()
    expect(box!.y).toBeLessThan(100) // top of the screen

    await expect(toast).not.toHaveClass(/is-on/, { timeout: 6000 })
    expect(Date.now() - clickedAt).toBeGreaterThanOrEqual(2300)
    // The old message is removed for screen readers too.
    await expect(page.getByRole('status')).toHaveText('')
  })
})
