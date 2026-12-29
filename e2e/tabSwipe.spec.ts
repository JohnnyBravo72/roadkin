import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { startInLanguage } from './helpers'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { mockProfileServer } from './profileMock'
import { coastQuest, mockQuestsServer } from './questsMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Swiping between the five main tabs (small-fixes batch F9, D84): a clear sideways swipe moves to
 * the tab beside it, in the tab bar's order; nothing else is taken over. Real touches, sent the
 * way a phone sends them (Chrome DevTools Protocol), so the browser scrolls as it would.
 */
test.use({ storageState: { cookies: [], origins: [] } })

async function start(page: Page) {
  await fakeOpenFreeMap(page.context())
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, 'en')
  await startSignedIn(page)
}

type Point = [number, number]

/** One finger from `from` to `to`, in a few moves, then lifted. */
async function swipe(page: Page, from: Point, to: Point) {
  const cdp = await page.context().newCDPSession(page)
  const at = ([x, y]: Point) => [{ x, y }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) })
  const steps = 8
  for (let i = 1; i <= steps; i += 1) {
    const point: Point = [
      from[0] + ((to[0] - from[0]) * i) / steps,
      from[1] + ((to[1] - from[1]) * i) / steps,
    ]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(point) })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

const left = (page: Page, y = 420) => swipe(page, [300, y], [120, y])
const right = (page: Page, y = 420) => swipe(page, [120, y], [300, y])
const heading = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible()

test('a sideways swipe moves to the next tab in the tab bar, and back; never round the ends', async ({
  page,
}) => {
  await start(page)
  await page.goto('/')
  await expect(page.locator('.screen')).toBeVisible()
  await right(page)
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/\/$/)

  await left(page)
  await expect(page).toHaveURL(/\/quest$/)
  await heading(page, 'Quest')
  await left(page)
  await expect(page).toHaveURL(/\/ride$/)
  // Onto Ride only opens the tab: no ride starts, nothing opens.
  await heading(page, 'Ride')
  await expect(page.locator('.sheet.is-open')).toHaveCount(0)
  await left(page)
  await expect(page).toHaveURL(/\/map$/)
  await heading(page, 'Map')
  // A swipe on the map moves the map; beside the title it still changes the tab.
  await left(page)
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/\/map$/)
  const title = (await page.locator('.map-tab .first-row').boundingBox())!
  await swipe(page, [270, title.y + 22], [60, title.y + 22])
  await expect(page).toHaveURL(/\/pitstop$/)
  await heading(page, 'Pitstop')
  await left(page)
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/\/pitstop$/)

  await right(page)
  await expect(page).toHaveURL(/\/map$/)
})

test('short, mostly vertical, or edge swipes change nothing; vertical scrolling still scrolls', async ({
  page,
}) => {
  await start(page)
  await page.goto('/quest')
  await heading(page, 'Quest')
  await swipe(page, [250, 420], [210, 420])
  await swipe(page, [250, 500], [150, 360])
  // From the screen's edges: the phone's back gesture.
  await swipe(page, [10, 420], [250, 420])
  await swipe(page, [382, 420], [150, 420])
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/\/quest$/)

  await page.goto('/ride')
  await heading(page, 'Ride')
  await swipe(page, [200, 700], [200, 250])
  await expect.poll(() => page.locator('.screen').evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await expect(page).toHaveURL(/\/ride$/)
})

test('a swipe on something that moves sideways itself, or on SOS, is left alone', async ({
  page,
}) => {
  await start(page)
  await page.goto('/ride')
  await heading(page, 'Ride')
  const chips = await page.locator('.screen .chips').first().boundingBox()
  expect(chips).not.toBeNull()
  const y = chips!.y + chips!.height / 2
  await swipe(page, [chips!.x + chips!.width - 30, y], [chips!.x + 30, y])
  const sos = await page.getByRole('button', { name: /SOS/ }).first().boundingBox()
  await swipe(page, [sos!.x + sos!.width / 2, sos!.y + sos!.height / 2], [40, sos!.y + 10])
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/\/ride$/)
})

test('inner pages never swipe to a tab', async ({ page }) => {
  await start(page)
  for (const inner of ['/settings', '/quest/challenges']) {
    await page.goto(inner)
    await expect(page.locator('.screen h1')).toBeVisible()
    await left(page)
    await right(page)
    await page.waitForTimeout(300)
    await expect(page).toHaveURL(new RegExp(`${inner}$`))
  }
})

test('a swipe begun on a placeholder still counts when the content takes its place', async ({
  page,
}) => {
  await start(page)
  await mockQuestsServer(page, [coastQuest()])
  let answer = () => {}
  const held = new Promise<void>((done) => (answer = done))
  await page.route('**/rest/v1/quests?**', async (route) => {
    await held
    await route.fallback()
  })
  await page.goto('/quest')
  const placeholder = (await page.locator('.hub-wait .quest-hero').boundingBox())!
  const y = placeholder.y + placeholder.height / 2
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] })
  await touch('touchStart', 300)
  await touch('touchMove', 220)
  answer()
  await expect(page.locator('.hub-wait')).toHaveCount(0)
  await touch('touchMove', 120)
  await touch('touchEnd')
  await expect(page).toHaveURL(/\/ride$/)
})

test.describe('the slide', () => {
  test.use({ reducedMotion: 'no-preference' })

  test('a swipe slides the next tab in from its side', async ({ page }) => {
    await start(page)
    await page.goto('/quest')
    await expect(page.locator('.screen')).toBeVisible()
    await left(page)
    await expect(page.locator('.screen')).toHaveAttribute('data-dir', 'forward')
    await heading(page, 'Ride')
    await right(page)
    await expect(page).toHaveURL(/\/quest$/)
    await expect(page.locator('.screen')).toHaveAttribute('data-dir', 'back')
  })
})

test.describe('with reduced motion', () => {
  test('a swipe switches tabs without the slide', async ({ page }) => {
    await start(page)
    await page.goto('/quest')
    await expect(page.locator('.screen')).toBeVisible()
    await left(page)
    await expect(page).toHaveURL(/\/ride$/)
    await expect(page.locator('.screen')).toHaveAttribute('data-dir', 'none')
  })
})
