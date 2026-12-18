import { expect, test } from '@playwright/test'
import { collectErrors, currentScreen, sosButton, tabBar } from './helpers'

const heading = (page: import('@playwright/test').Page) => page.getByRole('heading', { level: 1 })

test.describe('app shell (390×844)', () => {
  test('opens on Home with the tab bar and the SOS pill', async ({ page }) => {
    const errors = collectErrors(page)
    await page.goto('/')

    await expect(heading(page)).toHaveText('Home')
    await expect(page).toHaveTitle('Home · RoadKin')
    await expect(tabBar(page).getByRole('link')).toHaveText([
      'Home',
      'Quest',
      'Ride',
      'Map',
      'Pitstop',
    ])
    await expect(tabBar(page).getByRole('link', { name: 'Home' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(tabBar(page)).toBeInViewport()
    await expect(sosButton(page)).toBeInViewport()
    // First load does not slide.
    await expect(currentScreen(page)).toHaveAttribute('data-dir', 'none')
    expect(errors).toEqual([])
  })

  test('tabs switch screens, mark the current tab and slide forward', async ({ page }) => {
    await page.goto('/')
    const visits = [
      ['Quest', '/quest'],
      ['Ride', '/ride'],
      ['Map', '/map'],
      ['Pitstop', '/pitstop'],
      ['Home', '/'],
    ] as const

    for (const [name, path] of visits) {
      await tabBar(page).getByRole('link', { name }).click()
      await expect(page).toHaveURL(path)
      await expect(heading(page)).toHaveText(name)
      await expect(tabBar(page).getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
      await expect(tabBar(page).locator('[aria-current="page"]')).toHaveCount(1)
      await expect(currentScreen(page)).toHaveAttribute('data-dir', 'forward')
    }
  })

  test('the back button returns to the previous screen and slides the other way', async ({
    page,
  }) => {
    await page.goto('/')
    await page.getByRole('link', { name: 'Settings' }).click()
    await expect(page).toHaveURL('/settings')
    await expect(currentScreen(page)).toHaveAttribute('data-dir', 'forward')

    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page).toHaveURL('/')
    await expect(heading(page)).toHaveText('Home')
    await expect(currentScreen(page)).toHaveAttribute('data-dir', 'back')
  })

  test('keyboard focus lands on the new heading when the focused control leaves', async ({
    page,
  }) => {
    await page.goto('/')
    await page.getByRole('link', { name: 'Settings' }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/settings')
    await expect(heading(page)).toBeFocused()

    await page.getByRole('button', { name: 'Back' }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/')
    await expect(heading(page)).toBeFocused()

    // A tab bar link survives the navigation, so it keeps focus.
    await tabBar(page).getByRole('link', { name: 'Map' }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/map')
    await expect(tabBar(page).getByRole('link', { name: 'Map' })).toBeFocused()
  })

  test('slide direction stays right after a reload', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('link', { name: 'Settings' }).click()
    await expect(page).toHaveURL('/settings')
    await page.getByRole('link', { name: 'Privacy' }).click()
    await expect(page).toHaveURL('/settings/privacy')
    await page.goBack()
    await expect(page).toHaveURL('/settings')

    await page.reload()
    await expect(heading(page)).toHaveText('Settings')
    await expect(currentScreen(page)).toHaveAttribute('data-dir', 'none')

    // Privacy was visited before the reload: going there is still forward.
    await page.goForward()
    await expect(page).toHaveURL('/settings/privacy')
    await expect(currentScreen(page)).toHaveAttribute('data-dir', 'forward')

    await page.goBack()
    await expect(page).toHaveURL('/settings')
    await expect(currentScreen(page)).toHaveAttribute('data-dir', 'back')

    // The in-app back button still knows Home is behind Settings.
    const length = await page.evaluate(() => history.length)
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page).toHaveURL('/')
    await expect(currentScreen(page)).toHaveAttribute('data-dir', 'back')
    expect(await page.evaluate(() => history.length)).toBe(length)
  })

  test('browser back and forward slide the matching way', async ({ page }) => {
    await page.goto('/')
    // Wait for each screen, not just its address: going back before Map has rendered would
    // leave the Quest screen in place (no slide), which is not what this test is about.
    await tabBar(page).getByRole('link', { name: 'Quest' }).click()
    await expect(heading(page)).toHaveText('Quest')
    await tabBar(page).getByRole('link', { name: 'Map' }).click()
    await expect(heading(page)).toHaveText('Map')

    await page.goBack()
    await expect(page).toHaveURL('/quest')
    await expect(currentScreen(page)).toHaveAttribute('data-dir', 'back')

    await page.goBack()
    await expect(page).toHaveURL('/')
    await expect(currentScreen(page)).toHaveAttribute('data-dir', 'back')

    await page.goForward()
    await expect(page).toHaveURL('/quest')
    await expect(currentScreen(page)).toHaveAttribute('data-dir', 'forward')
  })

  for (const [old, path, name] of [
    ['/ride-out', '/ride', 'Ride'],
    ['/adventure', '/ride', 'Ride'],
    ['/weather', '/', 'Home'],
    ['/apex', '/pitstop', 'Pitstop'],
    ['/garage/kin', '/friends', 'Friends'],
    ['/garage/profile', '/settings/profile', 'Edit profile'],
    ['/garage/delete-account', '/settings/delete-account', 'Delete account'],
  ] as const) {
    test(`the old address ${old} opens ${path}`, async ({ page }) => {
      await page.goto(old)
      await expect(heading(page)).toHaveText(name)
      await expect(page).toHaveURL(path)
    })
  }

  test('back on a screen opened directly goes Home, sliding back, without new history', async ({
    page,
  }) => {
    await page.goto('/garage')
    await expect(heading(page)).toHaveText('Garage')
    const length = await page.evaluate(() => history.length)

    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page).toHaveURL('/')
    await expect(currentScreen(page)).toHaveAttribute('data-dir', 'back')
    expect(await page.evaluate(() => history.length)).toBe(length)
  })

  for (const [name, path] of [
    ['Home', '/'],
    ['Quest', '/quest'],
    ['Ride', '/ride'],
  ] as const) {
    test(`tapping the current tab (${name}) scrolls to the top without a history entry`, async ({
      page,
    }) => {
      await page.goto(path)
      await expect(heading(page)).toHaveText(name)
      const length = await page.evaluate(() => history.length)

      // Placeholder screens are short: make this one tall, mark it, and scroll down.
      await currentScreen(page).evaluate((el) => {
        ;(el.firstElementChild as HTMLElement).style.minHeight = '3000px'
        el.dataset.marker = 'same-screen'
        el.scrollTop = 1200
      })
      await expect.poll(() => currentScreen(page).evaluate((el) => el.scrollTop)).toBe(1200)

      await tabBar(page).getByRole('link', { name }).click()

      await expect.poll(() => currentScreen(page).evaluate((el) => el.scrollTop)).toBe(0)
      await expect(page).toHaveURL(path)
      expect(await page.evaluate(() => history.length)).toBe(length)
      // Same screen element: it was not re-mounted.
      await expect(currentScreen(page)).toHaveAttribute('data-marker', 'same-screen')
    })
  }

  test('Sign in has no tab bar and no SOS pill; Continue as guest brings both back', async ({
    page,
  }) => {
    await page.goto('/')
    const sos = sosButton(page)
    const onHome = await sos.boundingBox()

    await page.goto('/sign-in')
    await expect(page).toHaveTitle('Sign in · RoadKin')
    const nav = page.locator('nav.tabbar')

    await expect(nav).toHaveAttribute('inert', '')
    await expect(nav).not.toBeInViewport()
    await expect(sos).toHaveCount(0)

    // Keyboard users can't reach the hidden tab bar; the language switch is the first stop.
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'EN English' })).toBeFocused()
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => !!document.activeElement?.closest('.tabbar'))).toBe(false)
    }

    // In the app as a guest: the tab bar, and the pill in its usual place.
    await page.getByRole('button', { name: 'Continue as guest' }).click()
    await page.getByRole('button', { name: "Yes, I'm 16 or older" }).click()
    await expect(page).toHaveURL('/')
    await expect(nav).not.toHaveAttribute('inert')
    await expect(nav).toBeInViewport()
    await expect(sos).toBeInViewport()
    expect(await sos.boundingBox()).toEqual(onHome)
  })

  test('unknown addresses go Home without a slide', async ({ page }) => {
    await page.goto('/no-such-screen')
    await expect(page).toHaveURL('/')
    await expect(heading(page)).toHaveText('Home')
    await expect(currentScreen(page)).toHaveAttribute('data-dir', 'none')
  })
})
