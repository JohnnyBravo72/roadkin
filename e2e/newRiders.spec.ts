import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
} from './helpers'
import { ANDRIS, kinRow, mockKinServer } from './kinMock'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { mockProfileServer, type ProfileRow } from './profileMock'
import { coastQuest, mockQuestsServer } from './questsMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * A new rider's first minutes (project owner, 30 Dec 2026): the phone's language, an account in
 * sight, a name, two next steps on Home, inviting a friend, and where a quest starts.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const RIGA = { latitude: 56.95, longitude: 24.1 }
const introSeen = (page: Page) =>
  page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)

async function signedIn(page: Page, { lang = 'en', row = {} as Partial<ProfileRow> } = {}) {
  await mockSupabaseAuth(page)
  const profile = await mockProfileServer(page, { display_name: 'Anna', ...row })
  const kin = await mockKinServer(page)
  await mockQuestsServer(page, [
    coastQuest({
      id: 'q-far',
      title: { en: 'Far away', lv: 'Tālu prom' },
      quest_checkpoints: [{ id: 'far-1', position: 1, lat: 56.5, lng: 21 }],
    }),
    coastQuest(),
  ])
  await introSeen(page)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return { profile, kin }
}

for (const [locale, lang] of [
  ['lv-LV', 'lv'],
  ['ru-RU', 'ru'],
  ['de-DE', 'en'],
] as const) {
  test.describe(`a phone in ${locale}`, () => {
    test.use({ locale })
    test(`starts in ${lang}: the first screen, the intro and Sign in`, async ({ page }) => {
      await mockSupabaseAuth(page)
      await page.goto('/')
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        text(lang, 'intro.rideTogether.title'),
      )
      await page.getByRole('button', { name: text(lang, 'intro.skip'), exact: true }).click()
      await expect(page).toHaveURL('/sign-in')
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
    })
  })
}

for (const lang of LANGUAGE_CODES) {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 375, height: 667 },
    { width: 360, height: 640 },
  ]) {
    test(`"Create an account" is in sight, full size (${lang}, ${viewport.width}×${viewport.height})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await mockSupabaseAuth(page)
      await introSeen(page)
      await startInLanguage(page, lang)
      await page.goto('/sign-in')
      await page.evaluate(() => document.fonts.ready)
      const create = page.getByRole('button', { name: text(lang, 'auth.createAccount') })
      await expect(create).toBeInViewport({ ratio: 1 })
      const box = (await create.boundingBox())!
      const google = (await page
        .getByRole('button', { name: text(lang, 'auth.google') })
        .boundingBox())!
      expect(box.width).toBe(google.width)
      expect(box.height).toBeGreaterThanOrEqual(44)
    })
  }

  test(`the name at sign-up, and the name card, fit (${lang})`, async ({ page }) => {
    await mockSupabaseAuth(page)
    await introSeen(page)
    await startInLanguage(page, lang)
    await page.goto('/sign-in')
    await page.getByRole('button', { name: text(lang, 'auth.createAccount') }).click()
    await page.getByRole('button', { name: text(lang, 'auth.signUpButton'), exact: true }).click()
    await expect(page.getByRole('alert')).toHaveText(text(lang, 'auth.errors.enterName'))
    await expectNoHorizontalOverflow(page)
    await expectWordsFit(page)
    await expectTouchTargets(page)
  })
}

test('a rider without a name is asked once; Home greets them by it at once', async ({ page }) => {
  const errors = collectErrors(page)
  const { profile } = await signedIn(page, { row: { display_name: null } })
  await page.goto('/')
  const card = page.locator('.ask-once')
  await expect(card).toContainText("What's your name?")
  await expectWordsFit(page)
  await card.getByRole('textbox', { name: 'Name' }).fill('Anna')
  await card.getByRole('button', { name: 'Continue' }).click()
  await expect(card).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hi, Anna')
  expect(profile.row.display_name).toBe('Anna')
  expect(profile.findMeAnswers).toEqual([])
  expect(errors).toEqual([])
})

test('a rider who closes the name card is not asked again', async ({ page }) => {
  await signedIn(page, { row: { display_name: null } })
  await page.goto('/')
  await page.locator('.ask-once').getByRole('button', { name: 'Close' }).click()
  await page.reload()
  await expect(page.locator('.first-steps')).toBeVisible()
  await expect(page.locator('.ask-once')).toHaveCount(0)
})

test('Home: the first quest opens the nearest one, worked out on the phone', async ({
  page,
  context,
}) => {
  await fakeOpenFreeMap(context)
  await context.setGeolocation(RIGA)
  await context.grantPermissions(['geolocation'])
  const sent: string[] = []
  page.on('request', (request) => sent.push(request.url() + (request.postData() ?? '')))
  await signedIn(page)
  await page.goto('/')
  const steps = page.locator('.first-steps')
  await expect(steps).toContainText('Lighthouses of the gulf')
  await steps.getByRole('button', { name: /^A first quest near you/ }).click()
  await expect(page).toHaveURL('/quests/q-coast')
  expect(sent.filter((request) => /56\.95|24\.1\b/.test(request))).toEqual([])
})

test('Home: without location the first quest opens the Quest tab', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_ok, fail) =>
      fail?.({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError)
  })
  await signedIn(page)
  await page.goto('/')
  await page.getByRole('button', { name: /^A first quest near you/ }).click()
  await expect(page).toHaveURL('/quest')
})

test('Home: each step goes away when hidden or done, and stays away', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await signedIn(page)
  await page.goto('/')
  const steps = page.locator('.first-steps')
  await steps.getByRole('button', { name: 'Hide: A first quest near you' }).click()
  await expect(steps.getByRole('button', { name: /^A first quest/ })).toHaveCount(0)
  await steps.getByRole('button', { name: /^Invite a friend/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Invite a friend' })
  await sheet.getByRole('button', { name: 'Create an invite' }).click()
  await sheet.getByRole('button', { name: 'Copy link' }).click()
  await expect(steps).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible()
  await expect(steps).toHaveCount(0)
})

test('Home: a rider with a friend is not told to invite one', async ({ page }) => {
  const { kin } = await signedIn(page)
  kin.kin.push(kinRow(ANDRIS, '2026-12-01T10:00:00Z'))
  await page.goto('/')
  const steps = page.locator('.first-steps')
  await expect(steps.getByRole('button', { name: /^A first quest/ })).toBeVisible()
  await expect(steps.getByRole('button', { name: /^Invite/ })).toHaveCount(0)
})

test('Friends: Invite a friend is on top, in every section', async ({ page }) => {
  await signedIn(page)
  await page.goto('/friends')
  await page.getByRole('button', { name: 'Invite a friend' }).click()
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Create an invite' }),
  ).toBeVisible()
})

for (const lang of LANGUAGE_CODES) {
  test(`Home's steps, the invite and the start of a quest fit (${lang})`, async ({
    page,
    context,
  }) => {
    await fakeOpenFreeMap(context)
    await signedIn(page, { lang })
    const fits = async () => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
    }
    await page.goto('/')
    await expect(page.locator('.first-steps')).toBeInViewport({ ratio: 1 })
    await fits()
    await page.goto('/quests/q-coast')
    const begin = page.getByRole('button', { name: text(lang, 'quests.begin.open') })
    await expect(begin).toBeInViewport({ ratio: 1 })
    await fits()
    await begin.click()
    await expect(page.getByRole('dialog')).toContainText('Daugavgrīva')
    await fits()
  })
}

test('a quest says it begins at the first stop, with the way there', async ({ page, context }) => {
  await fakeOpenFreeMap(context)
  await signedIn(page)
  await page.goto('/quests/q-coast')
  await expect(page.getByText('It begins at the first stop: Daugavgrīva.')).toBeVisible()
  await page.getByRole('button', { name: 'Start quest' }).click()
  const sheet = page.getByRole('dialog', { name: 'Start quest' })
  await expect(sheet.getByRole('link', { name: 'Directions' })).toHaveAttribute(
    'href',
    /57\.060000,24\.030000/,
  )
  await sheet.getByRole('link', { name: "I'm there: take photo" }).click()
  await expect(page).toHaveURL('/quests/q-coast/checkin/cp-1')
  // The sheet left no step of its own behind.
  await page.goBack()
  await expect(page).toHaveURL('/quests/q-coast')
})
