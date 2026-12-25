import { expect, test, type Page } from '@playwright/test'
import { mockCheckinServer } from './checkinsMock'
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
import { fakeOpenFreeMap } from './openFreeMapMock'
import { storedPhoto } from './phonePhoto'
import { mockProfileServer } from './profileMock'
import { coastQuest, mockQuestsServer } from './questsMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * A completed quest's card (M10 task 4, RK-177, RK-142): made on the phone from the rider's own
 * check-in photos (story 1080 × 1920 or post 1080 × 1350), with the quest's name, date,
 * checkpoints and points and the wordmark; no map, no coordinates; Share or Download. Nothing is
 * uploaded: the card never leaves the phone but through Share or Download.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const CHECKPOINTS = ['cp-1', 'cp-2', 'cp-3']

async function start(page: Page, { lang = 'en', complete = true } = {}) {
  // The rider's three check-in photos, made in the page before it navigates.
  const photo = { bytes: await storedPhoto(page, 1200, 900), contentType: 'image/jpeg' }
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockQuestsServer(page, [coastQuest()])
  const server = await mockCheckinServer(page, {
    checkpoints: CHECKPOINTS,
    done: complete ? CHECKPOINTS : ['cp-1'],
    photos: complete ? [photo, photo, photo] : [photo],
  })
  // The phone's share sheet, as the test sees it.
  await page.addInitScript(() => {
    const shared: { name: string; type: string; size: number }[] = []
    ;(window as unknown as { shared: typeof shared }).shared = shared
    navigator.canShare = () => true
    navigator.share = async (data?: ShareData) => {
      for (const file of data?.files ?? []) {
        shared.push({ name: file.name, type: file.type, size: file.size })
      }
    }
  })
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return server
}

test.beforeEach(async ({ context }) => {
  await fakeOpenFreeMap(context)
})

const canvasSize = (page: Page) =>
  page.locator('canvas.quest-card-canvas').evaluate((canvas: HTMLCanvasElement) => ({
    width: canvas.width,
    height: canvas.height,
  }))

test("a completed quest's card: story or post, from the rider's own photos, to share or download", async ({
  page,
}) => {
  const errors = collectErrors(page)
  const server = await start(page)
  await page.goto('/quests/q-coast')
  await expect(page.getByText('Quest complete')).toBeVisible()
  await page.getByRole('link', { name: 'Make a quest card' }).click()
  await expect(page).toHaveURL(/\/quests\/q-coast\/card$/)
  await expect(page.getByText('It shows no map and no coordinates.')).toBeVisible()
  const card = page.getByRole('img', { name: 'The card for Lighthouses of the gulf' })
  await expect(card).toBeVisible()

  await expect.poll(() => canvasSize(page)).toEqual({ width: 1080, height: 1920 })
  // The rider's own photos are on it (the stored ones are dark green at the top).
  await expect
    .poll(() =>
      card.evaluate((canvas: HTMLCanvasElement) => {
        const [r, g, b] = canvas.getContext('2d')!.getImageData(100, 100, 1, 1).data
        return g > r && g > b
      }),
    )
    .toBe(true)
  // Each of the three photos, loaded with the rider's own session.
  expect(new Set(server.downloads).size).toBe(3)

  await page.getByRole('button', { name: 'Post' }).click()
  await expect(page.getByRole('button', { name: 'Post' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => canvasSize(page)).toEqual({ width: 1080, height: 1350 })

  await page.getByRole('button', { name: 'Share' }).click()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { shared: unknown[] }).shared))
    .toEqual([{ name: 'roadkin-quest-post.jpg', type: 'image/jpeg', size: expect.any(Number) }])

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download' }).click()
  expect((await download).suggestedFilename()).toBe('roadkin-quest-post.jpg')
  // The card never went to the server.
  expect(server.calls).toEqual([])
  expect(errors).toEqual([])
})

test('before the quest is complete there is no card', async ({ page }) => {
  await start(page, { complete: false })
  await page.goto('/quests/q-coast')
  await expect(page.getByRole('link', { name: 'Make a quest card' })).toHaveCount(0)
  await page.goto('/quests/q-coast/card')
  await expect(page.getByText('Complete the quest to make its card.')).toBeVisible()
})

for (const lang of LANGUAGE_CODES) {
  test(`the quest card fits a phone (${lang})`, async ({ page }, testInfo) => {
    await start(page, { lang })
    await page.goto('/quests/q-coast/card')
    await expect(
      page.getByRole('button', { name: text(lang, 'quests.card.download') }),
    ).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await expectNoHorizontalOverflow(page)
    await expectWordsFit(page)
    await expectTouchTargets(page)
    await page.screenshot({ path: testInfo.outputPath(`card-${lang}.png`), fullPage: true })
    await expectSosOnScreen(page)
  })
}
