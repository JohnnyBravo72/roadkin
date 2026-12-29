import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  expectNoHorizontalOverflow,
  expectSosOnScreen,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
} from './helpers'
import { mockKinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * When something breaks (M13 task 4): one screen leaves SOS and the tab bar standing; the whole app
 * still shows Call 112 and Reload.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const h1 = (page: Page) => page.getByRole('heading', { level: 1 })

async function start(page: Page, lang: string) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockKinServer(page, {})
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
}

for (const lang of LANGUAGE_CODES) {
  test(`a screen that breaks leaves SOS and the tabs working (${lang})`, async ({
    page,
  }, testInfo) => {
    await start(page, lang)
    // The admin area is the one part downloaded on its own: here the download fails.
    await page.route(/\/AdminScreen/, (route) => route.abort())
    await page.goto('/admin')
    await expect(h1(page)).toHaveText(text(lang, 'broken.title'))
    await page.screenshot({ path: testInfo.outputPath(`broken-${lang}.png`) })
    await expectNoHorizontalOverflow(page)
    await expectWordsFit(page)
    await expectTouchTargets(page)
    await expectSosOnScreen(page)

    await page.getByRole('link', { name: text(lang, 'broken.home') }).click()
    await expect(page).toHaveURL('/')
    await expect(h1(page)).not.toHaveText(text(lang, 'broken.title'))
  })

  test(`an app that breaks still calls 112 and reloads (${lang})`, async ({ page }, testInfo) => {
    await start(page, lang)
    // Something the frame itself needs fails, until the reload.
    await page.addInitScript(() => {
      if (sessionStorage.getItem('broke')) return
      sessionStorage.setItem('broke', '1')
      Object.defineProperty(navigator, 'onLine', {
        get() {
          throw new Error('made up')
        },
      })
    })
    await page.goto('/settings')
    await expect(h1(page)).toHaveText(text(lang, 'broken.appTitle'))
    await expect(page.getByRole('link', { name: text(lang, 'sos.call112') })).toHaveAttribute(
      'href',
      'tel:112',
    )
    await page.screenshot({ path: testInfo.outputPath(`broken-app-${lang}.png`) })
    await expectNoHorizontalOverflow(page)
    await expectWordsFit(page)
    await expectTouchTargets(page)

    await page.getByRole('button', { name: text(lang, 'broken.reload') }).click()
    await expect(h1(page)).toHaveText(text(lang, 'settings.title'))
  })
}
