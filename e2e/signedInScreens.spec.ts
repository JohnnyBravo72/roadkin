import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectNothingBehindTabBar,
  expectNoHorizontalOverflow,
  expectTabLabelsFit,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
} from './helpers'
import { ANDRIS, ANDRIS_CODE, mockKinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * The signed-in screens at 390×844 in every language (screens.spec.ts covers what a guest sees):
 * no sideways scroll, every word of headings and buttons whole, 44 px touch targets, tab labels
 * that fit, also before the web fonts load. Russian runs about a quarter longer than English.
 * A fake Supabase answers: nothing reaches the real project.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const h1 = (page: Page) => page.getByRole('heading', { level: 1 })

/** Each state: how to get there, and what shows once it has loaded. */
const STATES: Array<{ name: string; open: (page: Page, lang: string) => Promise<void> }> = [
  {
    name: 'Home',
    open: async (page, lang) => {
      await page.goto('/')
      await expect(page.getByRole('link', { name: text(lang, 'settings.title') })).toBeVisible()
    },
  },
  {
    name: 'Account and profile',
    open: async (page) => {
      await page.goto('/settings/account')
      await expect(page.getByText(RIDER.email)).toBeVisible()
      await expect(page.getByText('@rider_k7qm4x')).toBeVisible()
    },
  },
  {
    name: 'Edit profile',
    open: async (page) => {
      await page.goto('/settings/profile')
      await expect(page.locator('input[value="Mārtiņš Ozols"]')).toBeVisible()
    },
  },
  {
    name: 'Password: code sent',
    open: async (page, lang) => {
      await page.goto('/settings/password')
      await page.getByRole('button', { name: text(lang, 'settings.password.send') }).click()
      await expect(
        page.getByRole('button', { name: text(lang, 'settings.password.save') }),
      ).toBeVisible()
    },
  },
  {
    name: 'Delete account',
    open: async (page, lang) => {
      await page.goto('/settings/delete-account')
      await expect(page.getByText(text(lang, 'deleteAccount.final'))).toBeVisible()
    },
  },
  {
    name: 'Privacy',
    open: async (page, lang) => {
      await page.goto('/settings/privacy')
      await expect(
        page.getByRole('link', { name: new RegExp(text(lang, 'settings.privacy.find')) }),
      ).toBeVisible()
    },
  },
  {
    name: 'Privacy: Who can find me',
    open: async (page, lang) => {
      await page.goto('/settings/privacy/find')
      await expect(
        page.getByRole('radio', {
          name: new RegExp(text(lang, 'settings.privacy.findBy.link.label')),
        }),
      ).toBeChecked()
    },
  },
  {
    name: 'Friends: list and "Got a code?"',
    open: async (page) => {
      await page.goto('/friends')
      await expect(page.getByRole('listitem').filter({ hasText: 'Elīna' })).toBeVisible()
    },
  },
  {
    name: 'Friends: a new invite',
    open: async (page, lang) => {
      await page.goto('/friends')
      await page.getByRole('button', { name: text(lang, 'kin.invite.create') }).click()
      await expect(page.getByText('H4RV-9NQT')).toBeVisible()
    },
  },
  {
    name: 'Friends: an invite to answer',
    open: async (page) => {
      await page.goto(`/#kin=${ANDRIS_CODE}`)
      await expect(page.getByRole('heading', { level: 2, name: /Andris Ozols/ })).toBeVisible()
      await expect(page.getByText(ANDRIS.bike_model)).toBeVisible()
    },
  },
]

for (const lang of LANGUAGE_CODES) {
  test.describe(`signed-in screens at 390×844 (${lang})`, () => {
    test.beforeEach(async ({ page }) => {
      await mockSupabaseAuth(page)
      await mockProfileServer(page, {
        display_name: 'Mārtiņš Ozols',
        bike_model: 'Adventure tourer 1250',
        fuel_range_km: 380,
      })
      await mockKinServer(page, [
        {
          rider_id: '00000000-0000-4000-8000-0000000001b1',
          display_name: 'Elīna',
          avatar_path: null,
          bike_model: 'Ténéré 700',
          kin_since: '2026-12-01T10:00:00+00:00',
        },
      ])
      await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
      await startInLanguage(page, lang)
      await startSignedIn(page)
    })

    for (const state of STATES) {
      test(`${state.name}: no console errors, words fit, 44 px touch targets`, async ({ page }) => {
        const errors = collectErrors(page)
        await state.open(page, lang)
        await expect(page.locator('html')).toHaveAttribute('lang', lang)
        await expect(h1(page)).toBeVisible()
        // Measure the final layout: text reflows when the web fonts arrive.
        await page.evaluate(() => document.fonts.ready)

        await expectNoHorizontalOverflow(page)
        await expectWordsFit(page)
        await expectTouchTargets(page)
        await expectTabLabelsFit(page)
        expect(errors).toEqual([])
      })
    }

    test('screenshots for review (test-results)', async ({ page }, testInfo) => {
      test.skip(lang === 'en', 'the English screens are the design reference')
      for (const [index, state] of STATES.entries()) {
        await state.open(page, lang)
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({
          path: testInfo.outputPath(`${index + 1}-${state.name.replace(/\W+/g, '-')}-${lang}.png`),
          fullPage: true,
          animations: 'disabled',
        })
      }
    })

    test('nothing scrolls sideways before the web fonts load', async ({ page }) => {
      // Fallback fonts are wider: simulate a slow or failed font load.
      await page.route('**/*.woff2', (route) => route.abort())
      for (const state of STATES) {
        await state.open(page, lang)
        await expect(h1(page)).toBeVisible()
        await expectNoHorizontalOverflow(page)
      }
    })
  })
}

for (const lang of LANGUAGE_CODES) {
  test.describe(`signed-in screens on a short phone, 375×667 (${lang})`, () => {
    test.use({ viewport: { width: 375, height: 667 } })
    test.beforeEach(async ({ page }) => {
      await mockSupabaseAuth(page)
      await mockProfileServer(page, {
        display_name: 'Mārtiņš Ozols',
        bike_model: 'Adventure tourer 1250',
        fuel_range_km: 380,
      })
      await mockKinServer(page, [
        {
          rider_id: '00000000-0000-4000-8000-0000000001b1',
          display_name: 'Elīna',
          avatar_path: null,
          bike_model: 'Ténéré 700',
          kin_since: '2026-12-01T10:00:00+00:00',
        },
      ])
      await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
      await startInLanguage(page, lang)
      await startSignedIn(page)
    })

    test('nothing hides behind the tab bar: focused controls and the last one scroll clear of it', async ({
      page,
    }) => {
      for (const state of STATES) {
        await state.open(page, lang)
        await expect(h1(page)).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        await expectNothingBehindTabBar(page)
      }
    })
  })
}
