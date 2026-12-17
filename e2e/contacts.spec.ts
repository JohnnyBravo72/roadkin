import { expect, test, type Page } from '@playwright/test'
import { contactRow, mockContactsServer, type ContactRow } from './contactsMock'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  openSosByHolding,
  startInLanguage,
  text,
} from './helpers'
import { mockKinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Emergency contacts (M6 task 2, RK-089, RK-203, D76): added by the rider, told from the rider's own
 * phone, free to say no without an account, and there in an SOS without internet.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const ANDROID =
  'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1'

async function start(page: Page, rows: ContactRow[] = []) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockKinServer(page, {})
  const server = await mockContactsServer(page, rows)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, 'en')
  await startSignedIn(page)
  return server
}

/** A link's words: the part after body=, as the SMS app shows it. */
const wordsOf = (href: string | null) => decodeURIComponent(/body=(.*)$/.exec(href ?? '')![1])

test.describe('on Android', () => {
  test.use({ userAgent: ANDROID })

  test('a rider adds a contact and tells them in their language, with a link to say no', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const server = await start(page)
    await page.goto('/settings/sos')
    await page.getByRole('link', { name: 'Emergency contacts' }).click()
    await page.getByRole('button', { name: 'Add contact' }).click()

    await page.getByLabel('Name').fill('Mamma')
    await page.getByLabel('Phone number').fill('112')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText("isn't a full phone number")
    await page.getByLabel('Phone number').fill('26 000 001')
    await page.getByRole('button', { name: 'Latviešu' }).click()
    await page.getByRole('button', { name: 'Add', exact: true }).click()

    const tell = page.getByRole('link', { name: 'Tell Mamma' })
    await expect(tell).toBeVisible()
    await expect(page.getByText('+371 26 000 001')).toBeVisible()
    const href = await tell.getAttribute('href')
    expect(href).toMatch(/^sms:\+37126000001\?body=/)
    expect(wordsOf(href)).toContain('Anna Ozola pievienoja tevi kā ārkārtas kontaktpersonu')
    expect(wordsOf(href)).toContain(`/#contact=${server.rows[0].token}&lang=lv`)
    expect(errors).toEqual([])
  })

  test('in an SOS without internet, all of them get the position from the own phone', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation({ latitude: 47.36559, longitude: 8.524997, accuracy: 12 })
    await start(page, [
      contactRow('Mamma', { language: 'en' }),
      contactRow('Ojārs', { language: 'en', phone: '+37126000002', token: 'BCDEFGHJKMNPQRTV' }),
      contactRow('Ilga', { phone: null, opted_out_at: '2026-12-17T10:00:00Z' }),
    ])
    await page.goto('/')
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('roadkin.contacts')))
      .toContain('Ojārs')
    await context.setOffline(true)

    await openSosByHolding(page)
    const sheet = page.getByRole('dialog', { name: 'SOS' })
    await sheet.getByRole('button', { name: 'Breakdown' }).click()
    await expect(sheet).toContainText('47.36559, 8.52500')
    const all = await sheet.getByRole('link', { name: 'Text all of them' }).getAttribute('href')
    expect(all).toMatch(/^sms:\+37126000001,\+37126000002\?body=/)
    expect(wordsOf(all)).toBe(
      'My motorcycle has broken down and I need help. My position, within about 12 m: ' +
        'https://www.google.com/maps?q=47.36559,8.52500 Plus Code 8FVC9G8F+6X',
    )
    await expect(sheet.getByRole('link', { name: 'Call Mamma' })).toHaveAttribute(
      'href',
      'tel:+37126000001',
    )
    // Whoever opted out is not asked, not even from the rider's own phone.
    await expect(sheet).not.toContainText('Ilga')
  })
})

test.describe('on an iPhone', () => {
  test.use({ userAgent: IPHONE })

  test('on an iPhone several numbers go in the form iPhones take', async ({ page }) => {
    await start(page, [
      contactRow('Mamma'),
      contactRow('Ojārs', { phone: '+37126000002', token: 'BCDEFGHJKMNPQRTV' }),
    ])
    await page.goto('/')
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('roadkin.contacts')))
      .toContain('Ojārs')
    await openSosByHolding(page)
    await expect(page.getByRole('link', { name: 'Text all of them' })).toHaveAttribute(
      'href',
      /^sms:\/open\?addresses=\+37126000001,\+37126000002&body=/,
    )
  })
})

test('who opted out stays listed without the number, and can not be added again', async ({
  page,
}) => {
  const server = await start(page, [
    contactRow('Mamma', { phone: null, opted_out_at: '2026-12-17T10:00:00Z' }),
  ])
  server.refused.add('+37126000001')
  await page.goto('/settings/sos/contacts')
  await expect(page.getByText("Doesn't want to be your emergency contact.")).toBeVisible()
  await expect(page.getByRole('link', { name: /Tell Mamma/ })).toHaveCount(0)

  await page.getByRole('button', { name: 'Add contact' }).click()
  await page.getByLabel('Name').fill('Mother')
  await page.getByLabel('Phone number').fill('+371 26000001')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('asked not to be your emergency contact')
})

for (const lang of LANGUAGE_CODES) {
  test(`a contact says no without an account, in their own language (${lang})`, async ({
    page,
  }) => {
    const errors = collectErrors(page)
    await mockSupabaseAuth(page)
    const server = await mockContactsServer(page, [contactRow('Mamma')])
    const say = (key: string) => text(lang, `contacts.page.${key}`).split('{{name}}')[0]

    // Someone who has never opened the app: no intro, no Sign in, no tab bar.
    await page.goto(`/#contact=${server.rows[0].token}&lang=${lang}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(say('title'))
    await expect(page).toHaveURL(/\/contact$/)
    await expect(page.getByText('Anna Ozola').first()).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await expectNoHorizontalOverflow(page)
    await expectWordsFit(page)
    await expectTouchTargets(page)

    await page.getByRole('button', { name: say('optOut') }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(say('doneTitle'))
    expect(server.rows[0].phone).toBeNull()

    await page.getByRole('button', { name: say('mistake') }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(say('backTitle'))
    expect(server.refused.size).toBe(0)
    expect(errors).toEqual([])
  })
}

test('a link whose contact is gone says so and asks nothing', async ({ page }) => {
  await mockSupabaseAuth(page)
  await mockContactsServer(page, [])
  await page.goto('/#contact=ABCDEFGHJKMNPQRT&lang=en')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This link has ended')
  await expect(page.getByRole('main').getByRole('button')).toHaveCount(0)
})
