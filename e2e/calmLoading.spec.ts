import { expect, test, type Page } from '@playwright/test'
import { categoryRows } from './categoriesFixture'
import { FAKE_SUPABASE_URL } from './fakeSupabase'
import { collectErrors, startInLanguage, tabBar } from './helpers'
import { mockPitstop, mockTop, partner } from './pitstopMock'
import { mockProfileServer } from './profileMock'
import { coastQuest, mockQuestsServer } from './questsMock'
import { mockRoutes, routeRow } from './routesMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Calm loading (project owner, 29 Dec 2026), on a slow network: a drawing never stands in for a
 * cover that is on its way, nothing on screen moves, and what the phone has shows at once.
 */
const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const cover = (folder: string, n: number) => `${folder}/${ID(n)}/176699999900${n}.webp`

const QUESTS = [
  coastQuest({ id: ID(1), title: { en: 'Coast lights' }, cover_path: cover('quests', 1) }),
  coastQuest({ id: ID(2), title: { en: 'Castle day' }, cover_path: cover('quests', 2) }),
  coastQuest({
    id: ID(3),
    title: { en: 'Coffee and curves' },
    cover_path: cover('quests', 3),
    kind: 'partner',
    partners: { name: 'Kafejnīca' },
  }),
]
const ROUTES = [
  routeRow({ id: ID(4), title: { en: 'Along the sea' }, cover_path: cover('routes', 4) }),
  routeRow({ id: ID(5), title: { en: 'Forest road' }, cover_path: cover('routes', 5) }),
]
const CATEGORIES = categoryRows().map((row) => ({
  ...row,
  cover_path: `categories/${row.slug}/1766999999000.webp`,
}))
const PARTNER = partner({
  id: ID(6),
  category: 'stay',
  name: 'Viesu nams Ozoli',
  cover_path: cover('partners', 6),
})

interface Seen {
  /** How far anything moved by itself, as the browser measures it (0: nothing did). */
  shift: number
  moved: string[]
  /** Drawings painted anywhere, even for one frame. */
  drawings: string[]
  /** Loading states painted. */
  waits: number
}
declare global {
  interface Window {
    seen: Seen
  }
}

/** Watches every frame from the first one on. */
async function watch(page: Page) {
  await page.addInitScript(() => {
    const seen: Seen = { shift: 0, moved: [], drawings: [], waits: 0 }
    window.seen = seen
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & {
          value: number
          hadRecentInput: boolean
          sources: { node?: Node }[]
        }
        if (shift.hadRecentInput) continue
        seen.shift += shift.value
        for (const { node } of shift.sources) {
          const element = node instanceof Element ? node : node?.parentElement
          seen.moved.push(`${element?.tagName}.${element?.className} ${shift.value.toFixed(4)}`)
        }
      }
    })
    observer.observe({ type: 'layout-shift', buffered: true })
    const look = () => {
      for (const art of document.querySelectorAll('.screen .art, .screen .pitstop-art')) {
        const name = art.getAttribute('data-art') ?? 'pitstop'
        if (!seen.drawings.includes(name)) seen.drawings.push(name)
      }
      if (document.querySelector('.screen [aria-busy="true"]')) seen.waits += 1
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
}

const pictures: string[] = []

/** Every answer takes its time; the pictures even longer. */
async function slowNetwork(page: Page, { data = 500, picture = 900 } = {}) {
  await page.route(/\/storage\/v1\/object\/public\/partner-media\//, async (route) => {
    pictures.push(new URL(route.request().url()).pathname)
    await new Promise((done) => setTimeout(done, picture))
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="#7a4"/></svg>',
    })
  })
  await page.route(`${FAKE_SUPABASE_URL}/rest/**`, async (route) => {
    await new Promise((done) => setTimeout(done, data))
    await route.fallback()
  })
}

async function mocks(page: Page, quests = QUESTS) {
  await mockPitstop(page, [PARTNER], { places: {}, categories: CATEGORIES })
  await mockTop(page, {
    quests: [
      {
        place: 1,
        quest_id: ID(1),
        title: { en: 'Coast lights' },
        kind: 'thematic',
        completions: 4,
      },
      { place: 2, quest_id: ID(2), title: { en: 'Castle day' }, kind: 'thematic', completions: 2 },
    ],
  })
  await mockQuestsServer(page, quests)
  await mockRoutes(page, ROUTES)
}

async function guest(page: Page) {
  await startInLanguage(page, 'en')
  await mocks(page)
  await slowNetwork(page)
  await watch(page)
}

const shown = (page: Page) => page.locator('.screen .cover:not([data-waiting])')
const seen = (page: Page) => page.evaluate(() => window.seen)

test.beforeEach(() => void pictures.splice(0))

for (const [name, path, ready] of [
  ['the Quest tab', '/quest', '.quest-hero.photo-tile'],
  ['a list of quests', '/quest/thematic', '.quest-card'],
  ["a quest's page", `/quests/${ID(1)}`, '.fact-chips'],
  ['Pitstop', '/pitstop', 'a.service-tile'],
  ['a category', '/pitstop/services/stay', '.pitstop-partner'],
  ["a partner's page", `/pitstop/partners/${ID(6)}`, '.place-actions'],
  ['the route library', '/routes', '.route-card'],
  ["a route's page", `/routes/${ID(4)}`, '.fact-chips'],
] as const) {
  test(`${name}, for the first time: dark boxes, then its covers; no drawing, nothing moves`, async ({
    page,
  }) => {
    const errors = collectErrors(page)
    await guest(page)
    await page.goto(path)
    await expect(page.locator('.screen [aria-busy="true"]').first()).toBeAttached()
    await expect(page.locator(ready).first()).toBeVisible()
    await expect(page.locator('.screen .cover').first()).toBeVisible()
    await expect(page.locator('.screen .cover[data-waiting]')).toHaveCount(0)
    const { drawings, shift, moved } = await seen(page)
    expect(drawings).toEqual([])
    expect(shift, moved.join('\n')).toBeLessThan(0.001)
    expect(errors).toEqual([])
  })
}

test('opened again, the phone shows what it had at once, and downloads no picture twice', async ({
  page,
}) => {
  await guest(page)
  await page.goto('/quest')
  await expect(shown(page)).toHaveCount(3)
  const before = pictures.length
  // From here the network never answers: all there is comes from the phone.
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.route(`${FAKE_SUPABASE_URL}/**`, () => {})
  await page.reload()
  await expect(page.getByRole('link', { name: /Coast lights/ })).toBeVisible()
  await expect(shown(page)).toHaveCount(3)
  const { waits, drawings, shift } = await seen(page)
  expect({ waits, drawings, shift }).toEqual({ waits: 0, drawings: [], shift: 0 })
  expect(pictures).toHaveLength(before)
})

test('between tabs there is no loading for what this visit has seen', async ({ page }) => {
  await guest(page)
  const tab = (name: string) => tabBar(page).getByRole('link', { name })
  await page.goto('/quest')
  await expect(shown(page)).toHaveCount(3)
  await tab('Pitstop').click()
  await expect(page.locator('a.service-tile').first()).toBeVisible()
  await expect(page.locator('.screen .cover[data-waiting]')).toHaveCount(0)
  await page.evaluate(() => (window.seen.waits = 0))
  await tab('Quest').click()
  await expect(page.locator('.quest-hero.photo-tile')).toBeVisible()
  await expect(shown(page)).toHaveCount(3)
  await tab('Pitstop').click()
  await expect(page.locator('a.service-tile').first()).toBeVisible()
  expect((await seen(page)).waits).toBe(0)
})

test('only what really changed changes on screen', async ({ page }) => {
  await guest(page)
  await page.goto('/quest/thematic')
  await expect(shown(page)).toHaveCount(2)
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await mocks(page, [{ ...QUESTS[0], title: { en: 'Coast by night' } }, ...QUESTS.slice(1)])
  await slowNetwork(page)
  await page.reload()
  await expect(page.getByText('Coast lights')).toBeVisible()
  await page
    .locator('.quest-card')
    .nth(1)
    .evaluate((card) => (card.id = 'same'))
  await expect(page.getByText('Coast by night')).toBeVisible()
  await expect(page.locator('.quest-card#same')).toHaveCount(1)
  expect((await seen(page)).shift).toBeLessThan(0.001)
})

test('a quest that has no cover gets its drawing, once that is known', async ({ page }) => {
  await startInLanguage(page, 'en')
  await mocks(page, [coastQuest({ id: ID(1), title: { en: 'Coast lights' }, cover_path: null })])
  await slowNetwork(page)
  await page.goto('/quest/thematic')
  await expect(page.locator('.card-placeholder').first()).toBeVisible()
  await expect(page.locator('.screen .art')).toHaveCount(0)
  await expect(page.locator('.quest-card .art')).toBeVisible()
})

test('from a list, a quest opens with its name and cover already there', async ({ page }) => {
  await guest(page)
  await page.goto('/quest/thematic')
  await expect(shown(page)).toHaveCount(2)
  await page.locator('.quest-card').first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Coast lights' })).toBeVisible()
  await expect(page.locator('.sub-hero .cover:not([data-waiting])')).toBeVisible()
  await expect(page.locator('.page-placeholder')).toBeVisible()
  await expect(page.locator('.fact-chips')).toBeVisible()
  expect((await seen(page)).drawings).toEqual([])
})

test.describe('signed in', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('quests under way are kept on the phone, and gone from it after sign-out', async ({
    page,
  }) => {
    await mockSupabaseAuth(page)
    await mockProfileServer(page, { display_name: 'Anna Ozola' })
    await mocks(page)
    await page.route(/\/rest\/v1\/quest_runs\?.*$/, (route) =>
      route.fulfill({
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
        contentType: 'application/json',
        body: JSON.stringify([{ quest_id: ID(2), checkins: [{ status: 'done' }] }]),
      }),
    )
    await slowNetwork(page)
    await watch(page)
    await startSignedIn(page)
    await page.goto('/quest')
    await expect(page.locator('.quest-way')).toContainText('Castle day')
    await expect(page.locator('.screen .cover[data-waiting]')).toHaveCount(0)
    const { drawings, shift, moved } = await seen(page)
    expect(drawings).toEqual([])
    expect(shift, moved.join('\n')).toBeLessThan(0.001)
    const kept = () => page.evaluate(() => Object.keys(localStorage).join())
    expect(await kept()).toContain('quests:under-way')
    await page.goto('/settings/account')
    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect.poll(kept).not.toContain('quests:under-way')
    expect(await kept()).toContain('quests:thematic')
  })
})

test.describe('with motion', () => {
  test.use({ reducedMotion: 'no-preference' })

  test('a cover fades in over 150 ms the first time, and is simply there after', async ({
    page,
  }) => {
    await guest(page)
    await page.goto('/quest/thematic')
    const first = page.locator('.quest-card .cover').first()
    await expect(first).toHaveClass(/is-in/)
    await expect(first).toHaveCSS('transition-duration', '0.15s')
    await page.reload()
    await expect(first).not.toHaveAttribute('data-waiting')
    await expect(first).not.toHaveClass(/is-fresh/)
  })
})
