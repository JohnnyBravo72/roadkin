import { expect, test, type Page } from '@playwright/test'
import {
  LANGUAGE_STORAGE_KEY,
  openSosByHolding,
  sosButton,
  startInLanguage,
  toastRegion,
} from './helpers'

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const html = (page: Page) => page.locator('html')
const savedLanguage = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), LANGUAGE_STORAGE_KEY)

test.describe('languages (390×844)', () => {
  test('a new visitor gets English, and nothing is saved until they choose', async ({ page }) => {
    await page.goto('/sign-in')

    await expect(html(page)).toHaveAttribute('lang', 'en')
    await expect(heading(page)).toContainText('Find your road.')
    const languages = page.getByRole('group', { name: 'Language' })
    await expect(languages.getByRole('button', { name: 'EN English' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(languages.getByRole('button', { name: 'LV Latviešu' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(await savedLanguage(page)).toBeNull()
  })

  test('switching to Latvian on Sign in translates the app and is remembered', async ({ page }) => {
    await page.goto('/sign-in')
    await page.getByRole('button', { name: 'LV Latviešu' }).click()

    await expect(html(page)).toHaveAttribute('lang', 'lv')
    await expect(heading(page)).toContainText('Atrodi savu ceļu.')
    await expect(page).toHaveTitle('Pieteikties · RoadKin')
    await expect(toastRegion(page)).toHaveText('Valoda: latviešu')
    expect(await savedLanguage(page)).toBe('lv')

    await page.getByRole('button', { name: 'Turpināt kā viesis' }).click()
    await expect(heading(page)).toHaveText('Sākums')
    await expect(page.getByRole('navigation', { name: 'Galvenā' }).getByRole('link')).toHaveText([
      'Sākums',
      'Misijas',
      'Izbrauciens',
      'Karte',
      'Ceļojumi',
    ])

    // Still Latvian after a reload.
    await page.reload()
    await expect(html(page)).toHaveAttribute('lang', 'lv')
    await expect(heading(page)).toHaveText('Sākums')
    await expect(page).toHaveTitle('Sākums · RoadKin')
  })

  test('Garage switches back to English and remembers it', async ({ page }) => {
    await startInLanguage(page, 'lv')
    await page.goto('/garage')
    await expect(heading(page)).toHaveText('Garāža')

    await page
      .getByRole('group', { name: 'Valoda' })
      .getByRole('button', { name: 'EN English' })
      .click()

    await expect(html(page)).toHaveAttribute('lang', 'en')
    await expect(heading(page)).toHaveText('Garage')
    await expect(toastRegion(page)).toHaveText('Language: English')
    await expect(page.getByRole('group', { name: 'Language' })).toBeVisible()
    expect(await savedLanguage(page)).toBe('en')

    await page.reload()
    await expect(heading(page)).toHaveText('Garage')
  })

  test('the SOS sheet keeps Call 112 and the safety note in Latvian', async ({ page }) => {
    await startInLanguage(page, 'lv')
    await page.goto('/')
    await expect(sosButton(page)).toHaveCount(0) // no English label left behind
    const pill = page.getByRole('button', { name: 'SOS, saņemt palīdzību' })

    // A quick tap explains the hold, in Latvian.
    await pill.click()
    await expect(toastRegion(page)).toHaveText('Turi nospiestu, lai sauktu pēc palīdzības')
    await expect(page.locator('.sheet')).not.toHaveClass(/is-open/)

    await openSosByHolding(page, pill)
    const sheet = page.getByRole('dialog', { name: 'SOS' })
    await expect(sheet.getByRole('link', { name: 'Zvanīt 112' })).toHaveAttribute('href', 'tel:112')
    await expect(sheet).toContainText('Apdraudēta dzīvība? Zvani uzreiz 112.')
    await expect(sheet).toContainText('nekad neaizstāj glābšanas dienestus')
  })
})
