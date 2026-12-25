import { expect, test, type Page } from '@playwright/test'
import { mockCheckinServer } from './checkinsMock'
import { camerasOn, mockCamera, refuseCamera } from './fakeCamera'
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
import { expectNoMetadata, inspect } from './phonePhoto'
import { mockProfileServer } from './profileMock'
import { coastQuest, mockQuestsServer } from './questsMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * Checking in at a quest's checkpoint (M10 task 2, RK-176, RK-145): the app's own camera with the
 * photo rule and no gallery; on the shot one reading of the phone's position for the server, which
 * keeps only the distance; then the photo into its slot. What the server decides is the
 * database's rule (supabase/tests/checkins.test.sql).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const CHECKPOINTS = ['cp-1', 'cp-2', 'cp-3']
// Daugavgrīva, the first checkpoint.
const THERE = { latitude: 57.06, longitude: 24.03, accuracy: 8 }

async function start(page: Page, { lang = 'en', done = [] as string[] } = {}) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockQuestsServer(page, [coastQuest()])
  const server = await mockCheckinServer(page, { checkpoints: CHECKPOINTS, done })
  await mockCamera(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return server
}

test.beforeEach(async ({ context }) => {
  await fakeOpenFreeMap(context)
})

test('a check-in: the camera with the photo rule, one reading on the shot, then the photo', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(THERE)
  const server = await start(page)
  await page.goto('/quests/q-coast')
  await expect(page.getByText('Check in at a checkpoint to start this quest.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Check in' })).toHaveCount(3)
  await page.getByRole('link', { name: 'Check in' }).first().click()
  await expect(page).toHaveURL(/\/quests\/q-coast\/checkin\/cp-1$/)

  await expect(page.getByRole('heading', { name: 'Daugavgrīva' })).toBeVisible()
  await expect(page.getByText('Your bike with the lighthouse')).toBeVisible()
  await expect(page.getByText('keeps only how far you were from the checkpoint')).toBeVisible()
  // The app's own camera only: nothing to choose a photo from the gallery with.
  await expect(page.locator('input[type="file"]')).toHaveCount(0)
  // Nothing is read or sent before the shot.
  expect(server.calls).toEqual([])

  await page.getByRole('button', { name: 'Take photo' }).click()
  await expect(page.getByText('Checked in at Daugavgrīva')).toBeVisible()
  await expect(
    page.getByText('Carry on to the next checkpoint, today or another day.'),
  ).toBeVisible()
  expect(server.calls.map((call) => call.fn)).toEqual(['start_checkin', 'finish_checkin'])
  expect(server.calls[0].body).toEqual({ checkpoint: 'cp-1', lat: 57.06, lng: 24.03, accuracy: 8 })
  const [path, file] = [...server.files.entries()][0]
  expect(path).toMatch(new RegExp(`^${RIDER.id}/[0-9a-f-]{36}\\.(webp|jpg)$`))
  expectNoMetadata(file.bytes)
  // The fake camera shows 1280 × 720: kept as it is, under 1600 px.
  expect(await inspect(page, file.bytes, file.contentType)).toMatchObject({
    width: 1280,
    height: 720,
  })
  // The camera is off once the photo is taken.
  expect(await camerasOn(page)).toBe(0)

  await page.getByRole('link', { name: 'Back to the quest' }).click()
  await expect(page.getByText('1 of 3 checked in.')).toBeVisible()
  await expect(page.locator('.quest-checkpoint').first()).toContainText('Checked in')
  await expect(page.getByRole('link', { name: 'Check in' })).toHaveCount(2)
  expect(errors).toEqual([])
})

test('too far: says how far, uploads nothing, and the camera comes back', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(THERE)
  const server = await start(page)
  server.next = { result: 'too_far', distance_m: 340 }
  await page.goto('/quests/q-coast/checkin/cp-1')
  await page.getByRole('button', { name: 'Take photo' }).click()
  await expect(page.getByRole('alert')).toContainText(
    "You're 340 m from the checkpoint. Get within 200 m of it, then try again.",
  )
  expect(server.files.size).toBe(0)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('button', { name: 'Take photo' })).toBeVisible()
})

test('with location off, it says so and sends nothing', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_ok, fail) =>
      fail?.({
        code: 1,
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
        message: '',
      } as GeolocationPositionError)
  })
  const server = await start(page)
  await page.goto('/quests/q-coast/checkin/cp-1')
  await page.getByRole('button', { name: 'Take photo' }).click()
  await expect(page.getByRole('alert')).toContainText(
    "Location is off for RoadKin in this phone's settings.",
  )
  expect(server.calls).toEqual([])
})

test('with the camera refused, it says a check-in needs a photo taken there', async ({ page }) => {
  const server = await start(page)
  await page.goto('/quests/q-coast')
  // Refused from now on in this page; the check-in opens without reloading it.
  await refuseCamera(page, 'NotAllowedError')
  await page.getByRole('link', { name: 'Check in' }).first().click()
  await expect(page.getByRole('alert')).toContainText(
    "The camera is off for RoadKin in this phone's settings.",
  )
  expect(server.calls).toEqual([])
})

test("a review that didn't count the check-ins says why, and they can be done again", async ({
  page,
}) => {
  const server = await start(page, { done: ['cp-1'] })
  server.run = {
    id: 'run-1',
    status: 'active',
    review: 'rejected',
    completed_at: null,
    review_note: 'The photo shows no lighthouse.',
  }
  server.checkins = []
  await page.goto('/quests/q-coast')
  await expect(page.locator('.form-msg').filter({ hasText: "weren't counted" })).toContainText(
    "These check-ins weren't counted: The photo shows no lighthouse. Check in again where it says Check in.",
  )
  await expect(page.getByRole('link', { name: 'Check in' })).toHaveCount(3)
})

test('a quest waiting for review says so on its page, and offers no check-in', async ({ page }) => {
  const server = await start(page, { done: ['cp-1', 'cp-2', 'cp-3'] })
  server.run = {
    id: 'run-1',
    status: 'active',
    review: 'pending',
    completed_at: null,
    review_note: null,
  }
  server.checkins[2].status = 'flagged'
  await page.goto('/quests/q-coast')
  await expect(page.getByText('Waiting for review')).toBeVisible()
  await expect(page.getByText('Being checked')).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Check in' })).toHaveCount(0)
})

test('the last checkpoint completes the quest', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 57.75, longitude: 24.36, accuracy: 10 })
  await start(page, { done: ['cp-1', 'cp-2'] })
  await page.goto('/quests/q-coast')
  await expect(page.getByText('2 of 3 checked in.')).toBeVisible()
  await page.getByRole('link', { name: 'Check in' }).click()
  await page.getByRole('button', { name: 'Take photo' }).click()
  await expect(page.getByText('That was the last one: the quest is complete.')).toBeVisible()
  // Its points (M10 task 3).
  await expect(page.getByText('+150 points')).toBeVisible()
  await expect(page.getByText('Daily limit reached')).toHaveCount(0)
  await page.getByRole('link', { name: 'Back to the quest' }).click()
  await expect(page.getByText('Quest complete')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Check in' })).toHaveCount(0)
})

test("with the day's 1 000 points nearly full, it says the rest isn't counted", async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 57.75, longitude: 24.36, accuracy: 10 })
  const server = await start(page, { done: ['cp-1', 'cp-2'] })
  server.paid = 40
  await page.goto('/quests/q-coast/checkin/cp-3')
  await page.getByRole('button', { name: 'Take photo' }).click()
  await expect(page.getByText('+40 points')).toBeVisible()
  await expect(page.getByText("Daily limit reached: the rest isn't counted.")).toBeVisible()
})

for (const lang of LANGUAGE_CODES) {
  test(`check-ins fit a phone (${lang})`, async ({ page, context }, testInfo) => {
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation(THERE)
    const server = await start(page, { lang, done: ['cp-1'] })
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`), fullPage: true })
      await expectSosOnScreen(page)
    }

    await page.goto('/quests/q-coast')
    await expect(
      page.getByRole('link', { name: text(lang, 'quests.progress.checkIn') }),
    ).toHaveCount(2)
    await fits('progress')

    await page
      .getByRole('link', { name: text(lang, 'quests.progress.checkIn') })
      .first()
      .click()
    await expect(
      page.getByRole('button', { name: text(lang, 'quests.checkin.shoot') }),
    ).toBeEnabled()
    await fits('camera')

    server.next = { result: 'too_far', distance_m: 1240 }
    await page.getByRole('button', { name: text(lang, 'quests.checkin.shoot') }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await fits('too-far')
  })
}
