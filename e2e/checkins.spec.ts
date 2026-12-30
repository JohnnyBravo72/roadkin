import { expect, test, type Page } from '@playwright/test'
import { mockCheckinServer } from './checkinsMock'
import { cameraRequests, camerasOn, mockCamera, refuseCamera } from './fakeCamera'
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
 * photo rule and no gallery; GPS from when the screen opens, the best reading after the shot for
 * the server, which keeps only the distance and accuracy; then the photo into its slot. What the server decides is the
 * database's rule (supabase/tests/checkins.test.sql).
 */
test.use({ storageState: { cookies: [], origins: [] } })

const CHECKPOINTS = ['cp-1', 'cp-2', 'cp-3']
// Daugavgrīva, the first checkpoint.
const THERE = { latitude: 57.06, longitude: 24.03, accuracy: 8 }

async function start(
  page: Page,
  { lang = 'en', done = [] as string[], inOrder = false, cameras = 1, long = false } = {},
) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  const quest = coastQuest({ in_order: inOrder })
  if (long) {
    const all = (words: string) => ({ en: words, lv: words, ru: words })
    quest.quest_checkpoints[0].name = all('Daugavgrīvas bākas skatu laukums pie Buļļupes ietekas')
    quest.quest_checkpoints[0].photo_rule = all(
      'Tavs motocikls ar bāku fonā, no jūras puses, lai redzams viss tornis un numura zīme nav salasāma',
    )
  }
  await mockQuestsServer(page, [quest])
  const server = await mockCheckinServer(page, { checkpoints: CHECKPOINTS, done })
  await mockCamera(page, { cameras })
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return server
}

const next = (page: Page) => page.locator('.quest-next')
/** The way to the camera from the quest's page. */
const takePhoto = (page: Page) => next(page).getByRole('link', { name: 'Take photo' })
const doneList = (page: Page) => page.locator('.quest-done')

test.beforeEach(async ({ context }) => {
  await fakeOpenFreeMap(context)
})

test('a check-in: the camera with the photo rule, where the rider stands, then the photo', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(THERE)
  const server = await start(page)
  await page.goto('/quests/q-coast')
  await expect(page.getByText('Take the photo at this stop to start the quest.')).toBeVisible()
  await expect(next(page)).toContainText('Stop 1 of 3')
  await expect(doneList(page)).toHaveCount(0)
  await takePhoto(page).click()
  await expect(page).toHaveURL(/\/quests\/q-coast\/checkin\/cp-1$/)

  await expect(page.getByRole('heading', { name: 'Daugavgrīva' })).toBeVisible()
  await expect(page.getByText('Your bike with the lighthouse')).toBeVisible()
  // What is kept is behind a tap (28 Dec 2026).
  await expect(page.getByText('RoadKin keeps how far you were from the stop')).toBeHidden()
  await page.getByText('What happens with your position').click()
  await expect(page.getByText('RoadKin keeps how far you were from the stop')).toBeVisible()
  // The app's own camera only: nothing to choose a photo from the gallery with.
  await expect(page.locator('input[type="file"]')).toHaveCount(0)
  // Where the rider stands, live, on the phone: nothing is sent before the shot.
  await expect(page.locator('.gps-line')).toHaveText("You're here0 m away, GPS ±8 m")
  expect(server.calls).toEqual([])

  await page.getByRole('button', { name: 'Take photo' }).click()
  // The quest's page comes back by itself, at the next stop's card.
  await expect(page.getByText('Checked in at Daugavgrīva')).toBeVisible()
  await expect(page).toHaveURL(/\/quests\/q-coast$/)
  await expect(next(page)).toContainText('Stop 2 of 3')
  await expect(next(page)).toContainText('Saulkrasti')
  await expect(next(page)).toBeInViewport({ ratio: 0.9 })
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

  // The map: the finished stop is done, the next one stands out.
  await expect(page.getByText('1 of 3 done')).toBeVisible()
  await expect(page.locator('.route-pin')).toHaveText(['1', '2', '3'])
  await expect(page.getByRole('img', { name: 'Stop 1, done' })).toHaveClass(/is-done/)
  await expect(page.getByRole('img', { name: 'Stop 2, your next stop' })).toHaveClass(/is-next/)
  // Done is folded, and loads the rider's own photo only when opened; later stops aren't listed.
  await expect(page.getByText('Salacgrīva')).toHaveCount(0)
  await expect(page.getByText('Daugavgrīva', { exact: true })).toBeHidden()
  expect(server.downloads).toEqual([])
  await doneList(page).locator('summary').click()
  await expect(doneList(page)).toContainText('1. Daugavgrīva')
  await expect(page.getByRole('img', { name: 'Your photo at Daugavgrīva' })).toBeVisible()
  expect(server.downloads).toEqual([path])
  expect(errors).toEqual([])
})

test('in any order: the nearest stop left is next, and a tap on another mark picks that one', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  // By Salacgrīva, the third stop.
  await context.setGeolocation({ latitude: 57.74, longitude: 24.36, accuracy: 10 })
  await start(page, { done: ['cp-1'] })
  await page.goto('/quests/q-coast')
  await expect(next(page)).toContainText('Stop 3 of 3')
  await expect(next(page)).toContainText('1 km from you')
  await expect(page.getByText('tap another mark on the map to go there instead')).toBeVisible()

  await page.getByRole('button', { name: 'Go to stop 2 next' }).click()
  await expect(next(page)).toContainText('Stop 2 of 3')
  await expect(page.getByRole('img', { name: 'Stop 2, your next stop' })).toBeVisible()
  // The done one can't be picked.
  await expect(page.getByRole('button', { name: /^Go to stop/ })).toHaveCount(1)
  await takePhoto(page).click()
  await expect(page).toHaveURL(/\/checkin\/cp-2$/)
})

test('on the way, the distance to the next stop follows the rider, in metres near it', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 57.08, longitude: 24.03, accuracy: 10 })
  await start(page)
  await page.goto('/quests/q-coast')
  await expect(next(page)).toContainText('2 km from you')
  await context.setGeolocation({ latitude: 57.06306, longitude: 24.03, accuracy: 10 })
  await expect(next(page)).toContainText('340 m from you')
})

test('in order: the next stop is the first one left, and no mark can be picked', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 57.75, longitude: 24.36, accuracy: 10 })
  await start(page, { done: ['cp-1'], inOrder: true })
  await page.goto('/quests/q-coast')
  await expect(next(page)).toContainText('Stop 2 of 3')
  await expect(page.getByRole('img', { name: 'Stop 3', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Go to stop/ })).toHaveCount(0)
})

test('two cameras: it opens with the back one, the front one is mirrored only on screen, and the choice stays for the quest', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(THERE)
  const server = await start(page, { cameras: 2 })
  const video = page.locator('.checkin-camera__video')
  // The last one asked for: the dev server mounts the screen twice.
  const facing = async () =>
    ((await cameraRequests(page)).at(-1)!.video as { facingMode: { ideal: string } }).facingMode
      .ideal
  await page.goto('/quests/q-coast')
  await takePhoto(page).click()
  await expect(page.getByRole('button', { name: 'Take photo' })).toBeEnabled()
  expect(await facing()).toBe('environment')
  await expect(video).toHaveCSS('transform', 'none')

  await page.getByRole('button', { name: 'Switch to the front camera' }).click()
  await expect(page.getByRole('button', { name: 'Switch to the back camera' })).toBeEnabled()
  expect(await facing()).toBe('user')
  await expect(video).toHaveCSS('transform', 'matrix(-1, 0, 0, 1, 0, 0)')
  // The back one is off.
  expect(await camerasOn(page)).toBe(1)

  await page.getByRole('button', { name: 'Take photo' }).click()
  await expect(next(page)).toContainText('Stop 2 of 3')
  // The saved photo isn't mirrored: its left is still red.
  const file = [...server.files.values()][0]
  const reds = await page.evaluate(
    async ({ bytes, type }) => {
      const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type }))
      const canvas = new OffscreenCanvas(image.width, image.height)
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      return [0.25, 0.75].map((x) => {
        const [r, g] = context.getImageData(image.width * x, image.height / 2, 1, 1).data
        return r - g > 100
      })
    },
    { bytes: [...file.bytes], type: file.contentType },
  )
  expect(reds).toEqual([true, false])

  // The next stop opens with the front one, also after the app was closed.
  await page.reload()
  await takePhoto(page).click()
  await expect(page.getByRole('button', { name: 'Switch to the back camera' })).toBeEnabled()
  expect(await facing()).toBe('user')
})

test('with one camera there is no switch', async ({ page }) => {
  await start(page)
  await page.goto('/quests/q-coast/checkin/cp-1')
  await expect(page.getByRole('button', { name: 'Take photo' })).toBeEnabled()
  await expect(page.getByRole('button', { name: /Switch to/ })).toHaveCount(0)
})

test('a front camera that fails to start: Try again opens the back one', async ({ page }) => {
  await start(page, { cameras: 2 })
  await page.goto('/quests/q-coast/checkin/cp-1')
  await expect(page.getByRole('button', { name: 'Take photo' })).toBeEnabled()
  await refuseCamera(page, 'NotReadableError')
  await page.getByRole('button', { name: 'Switch to the front camera' }).click()
  await expect(page.getByRole('alert')).toContainText("The camera didn't start.")
  await refuseCamera(page, null)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('button', { name: 'Switch to the front camera' })).toBeEnabled()
})

/** How many times the page is following the phone's position right now. */
const watching = (page: Page) =>
  page.evaluate(() => (window as unknown as { watching: Set<number> }).watching.size)

async function countWatches(page: Page) {
  await page.addInitScript(() => {
    const on = new Set<number>()
    ;(window as unknown as { watching: Set<number> }).watching = on
    const { geolocation } = navigator
    const watch = geolocation.watchPosition.bind(geolocation)
    const clear = geolocation.clearWatch.bind(geolocation)
    geolocation.watchPosition = (...args) => {
      const id = watch(...args)
      on.add(id)
      return id
    }
    geolocation.clearWatch = (id) => {
      on.delete(id)
      clear(id)
    }
  })
}

test('a poor first reading that improves: the photo waits for it, and is taken once', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  // The first reading: 1 km off, and it says so.
  await context.setGeolocation({ latitude: 57.069, longitude: 24.03, accuracy: 900 })
  await countWatches(page)
  const server = await start(page)
  await page.goto('/quests/q-coast')
  await takePhoto(page).click()
  const gps = page.locator('.gps-line')
  await expect(gps).toHaveText('GPS is still settling±900 m')
  await page.getByRole('button', { name: 'Take photo' }).click()
  await expect(page.getByText('Your photo is kept.')).toBeVisible()
  await expect(page.getByRole('img', { name: 'The photo you took' })).toBeVisible()
  await page.waitForTimeout(1200)
  expect(server.calls).toEqual([])

  await context.setGeolocation({ latitude: 57.0603, longitude: 24.03, accuracy: 12 })
  await expect(page.getByText('Checked in at Daugavgrīva')).toBeVisible()
  expect(server.calls.map((call) => call.fn)).toEqual(['start_checkin', 'finish_checkin'])
  expect(server.calls[0].body).toMatchObject({ lat: 57.0603, accuracy: 12 })
  expect(server.files.size).toBe(1)
})

test('the best recent reading counts, and GPS stops with the screen', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ ...THERE, latitude: 57.0603 })
  await countWatches(page)
  await start(page)
  await page.goto('/quests/q-coast/checkin/cp-1')
  const gps = page.locator('.gps-line')
  await expect(gps).toHaveText("You're here33 m away, GPS ±8 m")
  expect(await watching(page)).toBe(1)
  await context.setGeolocation({ latitude: 57.061, longitude: 24.03, accuracy: 95 })
  await page.waitForTimeout(500)
  await expect(gps).toHaveText("You're here33 m away, GPS ±8 m")
  await page.locator('.backbar button, .backbar a').first().click()
  await expect(page.locator('.gps-line')).toHaveCount(0)
  await expect(page.locator('.quest-next')).toBeVisible()
  // Only the quest page's own, for the distance to the next stop.
  await expect.poll(() => watching(page)).toBe(1)
  await page.goto('/quest')
  expect(await watching(page)).toBe(0)
})

test('a server that says not yet is asked again by itself, with the same photo', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(THERE)
  const server = await start(page)
  server.next = { result: 'too_far', distance_m: 260 }
  await page.goto('/quests/q-coast/checkin/cp-1')
  await page.getByRole('button', { name: 'Take photo' }).click()
  await expect(page.getByText('Checked in at Daugavgrīva')).toBeVisible({ timeout: 15_000 })
  expect(server.calls.map((call) => call.fn)).toEqual([
    'start_checkin',
    'start_checkin',
    'finish_checkin',
  ])
  expect(server.files.size).toBe(1)
})

test('a photo that did not get through is sent again, not taken again', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(THERE)
  const server = await start(page)
  let cut = true
  await page.route(/\/storage\/v1\/object\/checkin-photos\//, (route) =>
    cut ? route.abort() : route.fallback(),
  )
  await page.goto('/quests/q-coast/checkin/cp-1')
  await page.getByRole('button', { name: 'Take photo' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  cut = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('Checked in at Daugavgrīva')).toBeVisible()
  expect(server.calls.map((call) => call.fn)).toEqual(['start_checkin', 'finish_checkin'])
})

test('too far for a minute: says how far, keeps the photo, and Try again uses it', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  // 340 m north of the stop; its radius is 200 m.
  await context.setGeolocation({ latitude: 57.06306, longitude: 24.03, accuracy: 10 })
  await page.clock.install()
  const server = await start(page)
  await page.goto('/quests/q-coast/checkin/cp-1')
  await expect(page.locator('.gps-line')).toHaveText('340 m away, GPS ±10 m')
  await page.getByRole('button', { name: 'Take photo' }).click()
  await expect(page.getByText('Your photo is kept.')).toBeVisible()
  await page.waitForTimeout(800)
  await page.clock.fastForward(61_000)
  await expect(page.getByRole('alert')).toContainText(
    "You're 340 m from the stop. Get within 200 m of it, then try again.",
  )
  // Not once was the server asked: the phone knows it isn't there.
  expect(server.calls).toEqual([])
  // The photo fills its frame: no empty bars.
  const shot = page.getByRole('img', { name: 'The photo you took' })
  await expect(shot).toHaveCSS('object-fit', 'cover')
  const frame = (await page.locator('.checkin-shot').boundingBox())!
  expect(await shot.boundingBox()).toEqual(frame)
  await expect(page.getByRole('button', { name: 'Take another photo' })).toBeVisible()

  const asked = (await cameraRequests(page)).length
  await context.setGeolocation(THERE)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('Checked in at Daugavgrīva')).toBeVisible()
  expect((await cameraRequests(page)).length).toBe(asked)
  expect(server.files.size).toBe(1)
})

test('with location off, it says so and sends nothing', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.watchPosition = (_ok, fail) => {
      fail?.({
        code: 1,
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
        message: '',
      } as GeolocationPositionError)
      return 1
    }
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
  await takePhoto(page).click()
  await expect(page.getByRole('alert')).toContainText(
    "The camera is off for RoadKin in this phone's settings.",
  )
  expect(server.calls).toEqual([])
})

test("a review that didn't count a check-in says why, and that stop is next again", async ({
  page,
}) => {
  const server = await start(page, { done: ['cp-1', 'cp-2', 'cp-3'], inOrder: true })
  server.run = {
    id: 'run-1',
    status: 'active',
    review: 'rejected',
    completed_at: null,
    review_note: 'The photo shows no lighthouse.',
  }
  // The database marks the rejected one so; the app asks only for the others.
  server.checkins = server.checkins.filter((row) => row.checkpoint_id !== 'cp-2')
  await page.goto('/quests/q-coast')
  await expect(page.locator('.form-msg').filter({ hasText: "weren't counted" })).toContainText(
    "These check-ins weren't counted: The photo shows no lighthouse. Take the photo there again: it's your next stop.",
  )
  await expect(next(page)).toContainText('Stop 2 of 3')
  await expect(page.getByText('2 of 3 done')).toBeVisible()
  await expect(takePhoto(page)).toBeVisible()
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
  await expect(page.getByText(/your photos from this quest can't be deleted/)).toBeVisible()
  await expect(next(page)).toHaveCount(0)
  await doneList(page).locator('summary').click()
  await expect(page.getByText('Counted. A moderator will take a look.')).toHaveCount(1)

  // Approved: it counts like the others.
  server.run = { ...server.run, status: 'completed', review: 'approved' }
  await page.reload()
  await doneList(page).locator('summary').click()
  await expect(doneList(page).getByText('Checked in')).toHaveCount(3)
})

test('the last checkpoint completes the quest', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 57.75, longitude: 24.36, accuracy: 10 })
  await start(page, { done: ['cp-1', 'cp-2'] })
  await page.goto('/quests/q-coast')
  await expect(page.getByText('2 of 3 done')).toBeVisible()
  await takePhoto(page).click()
  await page.getByRole('button', { name: 'Take photo' }).click()
  await expect(page.getByText('That was the last one: the quest is complete.')).toBeVisible()
  // Its points (M10 task 3).
  await expect(page.getByText('+150 points')).toBeVisible()
  await expect(page.getByText('Daily limit reached')).toHaveCount(0)
  await page.getByRole('link', { name: 'Back to the quest' }).click()
  await expect(page.getByText('Quest complete')).toBeVisible()
  await expect(next(page)).toHaveCount(0)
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

/*
 * The owner's finding on 0.9.17: Take photo was under the tab bar. The picture, the switch and
 * Take photo are on screen without scrolling, above the phone's own buttons (48 px here).
 */
for (const [width, height] of [
  [360, 640],
  [390, 844],
  [412, 732],
]) {
  for (const lang of LANGUAGE_CODES) {
    test(`the camera needs no scrolling at ${width} × ${height} (${lang})`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height })
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 32, bottom: 48 } })
      // The smallest phone also gets a long name and photo rule.
      await start(page, { lang, cameras: 2, long: width === 360 })
      await page.goto('/quests/q-coast/checkin/cp-1')
      const shoot = page.getByRole('button', { name: text(lang, 'quests.checkin.shoot') })
      await expect(shoot).toBeEnabled()
      await page.evaluate(() => document.fonts.ready)
      await expect(page.locator('.tabbar')).not.toBeInViewport()
      const view = page.locator('.checkin-camera__view')
      const change = page.getByRole('button', { name: text(lang, 'quests.checkin.toFront') })
      for (const part of [view, change, shoot]) {
        const box = (await part.boundingBox())!
        expect(box.y).toBeGreaterThan(32)
        expect(box.y + box.height).toBeLessThanOrEqual(height - 48)
        // Nothing lies over it: its middle is itself.
        expect(
          await part.evaluate((el) => {
            const { x, y, width, height } = el.getBoundingClientRect()
            return el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
          }),
        ).toBe(true)
      }
      expect((await view.boundingBox())!.height).toBeGreaterThan(240)
      expect(
        await page.locator('.screen').evaluate((el) => el.scrollHeight - el.clientHeight),
      ).toBeLessThanOrEqual(0)
      await expectSosOnScreen(page)
      await page.screenshot({ path: testInfo.outputPath(`camera-${width}-${lang}.png`) })
    })
  }
}

for (const lang of LANGUAGE_CODES) {
  test(`check-ins fit a phone (${lang})`, async ({ page, context }, testInfo) => {
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation(THERE)
    await start(page, { lang, done: ['cp-1'], cameras: 2 })
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`), fullPage: true })
      await expectSosOnScreen(page)
    }

    await page.goto('/quests/q-coast')
    await expect(next(page)).toBeVisible()
    await expect(page.locator('.route-pin.is-next')).toBeVisible()
    await doneList(page).locator('summary').click()
    await fits('progress')

    await next(page)
      .getByRole('link', { name: text(lang, 'quests.checkin.shoot') })
      .click()
    await expect(
      page.getByRole('button', { name: text(lang, 'quests.checkin.toFront') }),
    ).toBeEnabled()
    await expect(
      page.getByRole('button', { name: text(lang, 'quests.checkin.shoot') }),
    ).toBeEnabled()
    await fits('camera')

    await context.setGeolocation({ latitude: 57.26, longitude: 24.39, accuracy: 12 })
    await expect(page.locator('.gps-line')).toHaveClass(/is-here/)
    await fits('here')

    // Later, far from it.
    await page.clock.install()
    await page.clock.fastForward(11_000)
    await context.setGeolocation({ latitude: 57.75, longitude: 24.36, accuracy: 95 })
    await page.waitForTimeout(500)
    await fits('gps')
    await page.getByRole('button', { name: text(lang, 'quests.checkin.shoot') }).click()
    await fits('checking')
    await page.clock.fastForward(61_000)
    await expect(page.getByRole('alert')).toBeVisible()
    await fits('too-far')
  })
}
