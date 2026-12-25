import { expect, test, type Page } from '@playwright/test'
import { badgeRow, mockBadgesServer, type BadgeRow } from './badgesMock'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectSosOnScreen,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
} from './helpers'
import { mockPointsServer } from './pointsMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Progress › Awards (M11 task 1, RK-182, RK-230): each badge earned or how far, limited editions
 * first, a badge's sheet with how to earn it, and the "New badge" moment, once. What earns a badge
 * is the database's rule (supabase/tests/badges.test.sql).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

/** A Riga day this many days from today, as yyyy-mm-dd. */
const day = (offset: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Riga' }).format(
    new Date(Date.now() + offset * 86_400_000),
  )

const EARNED_AT = '2026-12-20T10:00:00Z'

const BADGES: BadgeRow[] = [
  badgeRow('first-quest', {
    name: { en: 'First quest', lv: 'Pirmais uzdevums' },
    how: { en: 'Complete any quest.', lv: 'Pabeidz jebkuru uzdevumu.' },
    points: 50,
    progress: 1,
    earned_at: EARNED_AT,
    seen_at: EARNED_AT,
  }),
  badgeRow('five-quests', {
    name: { en: 'Five quests', lv: 'Pieci uzdevumi' },
    how: { en: 'Complete five quests.', lv: 'Pabeidz piecus uzdevumus.' },
    threshold: 5,
    progress: 2,
    points: 100,
  }),
  badgeRow('thousand', {
    category: 'distance',
    rule: 'km',
    icon: 'route',
    name: { en: '1 000 km', lv: '1 000 km' },
    how: { en: 'Record 1 000 km.', lv: 'Ieraksti 1 000 km.' },
    threshold: 1000,
  }),
  badgeRow('garage', {
    category: 'garage',
    rule: 'bikes',
    icon: 'moto',
    tone: 'moss',
    name: { en: 'In the Garage', lv: 'Garāžā' },
    how: { en: 'Add your bike.', lv: 'Pievieno savu motociklu.' },
  }),
  badgeRow('this-week', {
    category: 'season',
    tone: 'visor',
    icon: 'sun',
    name: { en: 'Winter week', lv: 'Ziemas nedēļa' },
    how: { en: 'Complete a quest this week.', lv: 'Pabeidz uzdevumu šonedēļ.' },
    starts_on: day(-2),
    ends_on: day(5),
  }),
  badgeRow('autumn', {
    category: 'season',
    icon: 'sun',
    name: { en: 'Autumn closer', lv: 'Rudens noslēgums' },
    how: { en: 'Complete a quest in its week.', lv: 'Pabeidz uzdevumu tās nedēļā.' },
    starts_on: day(-20),
    ends_on: day(-10),
  }),
  badgeRow('spring', {
    category: 'season',
    icon: 'sun',
    name: { en: 'First ride of spring', lv: 'Pavasara pirmais' },
    how: { en: 'Complete a quest in its week.', lv: 'Pabeidz uzdevumu tās nedēļā.' },
    starts_on: day(10),
    ends_on: day(17),
  }),
]

async function start(page: Page, rows = BADGES, lang = 'en') {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockPointsServer(page, { balance: 360 })
  const server = await mockBadgesServer(page, rows)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return server
}

const tile = (page: Page, name: string) => page.locator('.badge-tile').filter({ hasText: name })

test('Awards shows each badge earned or how far, limited editions first', async ({ page }) => {
  const errors = collectErrors(page)
  const server = await start(page)
  await page.goto('/progress')
  await expect(page.getByRole('heading', { name: 'Awards', exact: true })).toBeVisible()
  await expect(page.getByText('1 of 7 earned')).toBeVisible()
  await expect(page.getByText(/^Badges never reward speed/)).toBeVisible()

  const groups = page.locator('.badges-group > h3')
  await expect(groups).toHaveText(['Limited editions', 'Distance', 'Quests', 'Garage'])
  await expect(tile(page, 'First quest')).toContainText('Earned 20 Dec')
  await expect(tile(page, 'Five quests')).toContainText('2 of 5')
  await expect(tile(page, '1 000 km')).toContainText('0 of 1000 km')
  await expect(tile(page, 'Autumn closer')).toContainText('Ended')
  await expect(tile(page, 'First ride of spring')).toContainText('Opens')

  await tile(page, 'Five quests').click()
  const sheet = page.getByRole('dialog', { name: 'Five quests' })
  await expect(sheet).toContainText('Complete five quests.')
  await expect(sheet).toContainText('+100 points')
  await expect(sheet.getByRole('progressbar', { name: 'How far' })).toHaveAttribute(
    'aria-valuenow',
    '2',
  )
  await sheet.getByRole('link', { name: 'Show me how' }).click()
  await expect(page).toHaveURL(/\/quest$/)

  await page.goto('/progress')
  await tile(page, 'Autumn closer').click()
  const ended = page.getByRole('dialog', { name: 'Autumn closer' })
  await expect(ended).toContainText('Ended')
  await expect(ended.getByRole('link', { name: 'Show me how' })).toHaveCount(0)
  // Nothing was new, so nothing was marked.
  expect(server.marked).toBe(0)
  expect(errors).toEqual([])
})

test('a badge earned since the last look shows once, as the New badge moment', async ({ page }) => {
  const rows = BADGES.map((row) =>
    row.slug === 'garage'
      ? { ...row, progress: 1, earned_at: '2026-12-25T09:00:00Z', seen_at: null }
      : row,
  )
  const server = await start(page, rows)
  await page.goto('/progress')
  const moment = page.getByRole('dialog', { name: '1 new badge' })
  await expect(moment).toContainText('In the Garage')
  await moment.getByRole('button', { name: /close/i }).click()
  await expect(page.locator('.sheet.is-open')).toHaveCount(0)
  await expect.poll(() => server.marked).toBe(1)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Awards', exact: true })).toBeVisible()
  await expect(tile(page, 'In the Garage')).toContainText('Earned 25 Dec')
  await expect(page.locator('.badges-new')).toHaveCount(0)
})

for (const lang of LANGUAGE_CODES) {
  test(`awards fit a phone (${lang})`, async ({ page }, testInfo) => {
    await start(page, BADGES, lang)
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`), fullPage: true })
      await expectSosOnScreen(page)
    }
    await page.goto('/progress')
    await expect(
      page.getByRole('heading', { name: text(lang, 'badges.title'), exact: true }),
    ).toBeVisible()
    await fits('awards')
    await tile(page, BADGES[1].name[lang] ?? BADGES[1].name.en).click()
    await expect(
      page.getByRole('dialog', { name: BADGES[1].name[lang] ?? BADGES[1].name.en }),
    ).toBeVisible()
    await fits('badge')
  })
}
