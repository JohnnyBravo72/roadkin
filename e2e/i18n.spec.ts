import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  LANGUAGE_STORAGE_KEY,
  openSosByHolding,
  sosButton,
  startInLanguage,
  toastRegion,
} from './helpers'
import { mockProfileServer } from './profileMock'
import { type AuthMock, mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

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
    await expect(page).toHaveTitle('Pierakstīties · RoadKin')
    await expect(toastRegion(page)).toHaveText('Valoda: latviešu')
    expect(await savedLanguage(page)).toBe('lv')

    await page.getByRole('button', { name: 'Turpināt kā viesis' }).click()
    // 16 or older, also as a guest (D77).
    await page.getByRole('button', { name: 'Jā, man ir 16 vai vairāk' }).click()
    await expect(heading(page)).toHaveText('Sākums')
    await expect(page.getByRole('navigation', { name: 'Galvenā' }).getByRole('link')).toHaveText([
      'Sākums',
      'Misijas',
      'Brauciens',
      'Karte',
      'Pitstops',
    ])

    // Still Latvian after a reload.
    await page.reload()
    await expect(html(page)).toHaveAttribute('lang', 'lv')
    await expect(heading(page)).toHaveText('Sākums')
    await expect(page).toHaveTitle('Sākums · RoadKin')
  })

  test('Settings › Units and language switches back to English and remembers it', async ({
    page,
  }) => {
    await startInLanguage(page, 'lv')
    await page.goto('/settings/language')
    await expect(heading(page)).toHaveText('Mērvienības un valoda')

    await page
      .getByRole('group', { name: 'Lietotnes valoda' })
      .getByRole('button', { name: 'EN English' })
      .click()

    await expect(html(page)).toHaveAttribute('lang', 'en')
    await expect(heading(page)).toHaveText('Units and language')
    await expect(toastRegion(page)).toHaveText('Language: English')
    await expect(page.getByRole('group', { name: 'App language' })).toBeVisible()
    expect(await savedLanguage(page)).toBe('en')

    await page.reload()
    await expect(heading(page)).toHaveText('Units and language')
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

  test('switching to Russian on Sign in translates the app and is remembered', async ({ page }) => {
    await page.goto('/sign-in')
    await expect(page.getByRole('group', { name: 'Language' }).getByRole('button')).toHaveText([
      'EN',
      'LV',
      'RU',
    ])
    await page.getByRole('button', { name: 'RU Русский' }).click()

    await expect(html(page)).toHaveAttribute('lang', 'ru')
    await expect(heading(page)).toContainText('Найди свою дорогу.')
    await expect(page).toHaveTitle('Вход · RoadKin')
    await expect(toastRegion(page)).toHaveText('Язык: русский')
    expect(await savedLanguage(page)).toBe('ru')

    await page.getByRole('button', { name: 'Продолжить как гость' }).click()
    await page.getByRole('button', { name: 'Да, мне 16 или больше' }).click()
    await expect(heading(page)).toHaveText('Главная')
    await expect(
      page.getByRole('navigation', { name: 'Основное меню' }).getByRole('link'),
    ).toHaveText(['Главная', 'Квесты', 'Поездка', 'Карта', 'Пит-стоп'])

    // Russian uses the same two fonts as English and Latvian (D70): both have Cyrillic.
    const fonts = await page.evaluate(() => ({
      heading: getComputedStyle(document.querySelector('h1')!).fontFamily,
      body: getComputedStyle(document.body).fontFamily,
    }))
    expect(fonts.heading).toMatch(/^"Unbounded Variable"/)
    expect(fonts.body).toMatch(/^"Onest Variable"/)

    await page.reload()
    await expect(html(page)).toHaveAttribute('lang', 'ru')
    await expect(page).toHaveTitle('Главная · RoadKin')
  })

  test('the SOS sheet keeps Call 112 and the safety note in Russian', async ({ page }) => {
    await startInLanguage(page, 'ru')
    await page.goto('/')
    await expect(sosButton(page)).toHaveCount(0)
    const pill = page.getByRole('button', { name: 'SOS, вызвать помощь' })

    await pill.click()
    await expect(toastRegion(page)).toHaveText('Удерживай, чтобы позвать на помощь')

    await openSosByHolding(page, pill)
    const sheet = page.getByRole('dialog', { name: 'SOS' })
    await expect(sheet.getByRole('link', { name: 'Позвонить 112' })).toHaveAttribute(
      'href',
      'tel:112',
    )
    await expect(sheet).toContainText('Угроза жизни? Звони сразу 112.')
    await expect(sheet).toContainText('никогда не заменяет экстренные службы')
  })
})

test.describe('the language on the account (auth emails use it)', () => {
  test('signing up in Russian gives the new account Russian', async ({ page }) => {
    const auth = await mockSupabaseAuth(page)
    await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
    await startInLanguage(page, 'ru')
    await page.goto('/sign-in')
    await page.getByRole('button', { name: 'Создать аккаунт' }).click()
    await page.getByRole('textbox', { name: 'E-mail', exact: true }).fill(RIDER.email)
    await page.getByRole('textbox', { name: 'Твоё имя' }).fill('Анна')
    await page.getByLabel('Новый пароль (минимум 8 символов)', { exact: true }).fill('secret-pass')
    await page.getByRole('button', { name: 'Создать аккаунт' }).click()
    await expect(heading(page)).toHaveText('Проверь почту')

    expect(auth.calls('signup')[0].body).toMatchObject({
      email: RIDER.email,
      data: { language: 'ru' },
    })
  })

  test('a signed-in rider who switches language saves it on the account', async ({ page }) => {
    const auth = await mockSupabaseAuth(page)
    await mockProfileServer(page)
    await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
    await startSignedIn(page)
    await page.goto('/settings/account')
    await expect(page.getByText(RIDER.email)).toBeVisible()
    // The account already says English, like the app: nothing to save.
    expect(languageSaves(auth)).toEqual([])

    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('link', { name: /Units and language/ }).click()
    await page
      .getByRole('group', { name: 'App language' })
      .getByRole('button', { name: 'RU Русский' })
      .click()
    await expect(heading(page)).toHaveText('Единицы и язык')
    await expect.poll(() => languageSaves(auth)).toEqual([{ language: 'ru' }])
  })

  test('on a phone where the rider never chose, the app follows the account', async ({ page }) => {
    const auth = await mockSupabaseAuth(page)
    await mockProfileServer(page)
    await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
    await startSignedIn(page, { language: 'lv' })
    await page.goto('/settings/account')
    await expect(heading(page)).toHaveText('Konts un profils')
    await expect(html(page)).toHaveAttribute('lang', 'lv')
    expect(languageSaves(auth)).toEqual([])
  })
})

/** The language saves the app sent (Supabase: PUT /user with data). */
function languageSaves(auth: AuthMock) {
  return auth
    .calls('user')
    .filter((request) => request.method === 'PUT' && request.body?.data !== undefined)
    .map((request) => request.body?.data)
}
