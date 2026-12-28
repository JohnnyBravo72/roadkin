import { expect, test, type Page } from '@playwright/test'
import { decodeQR } from 'qr/decode.js'
import {
  cameraRequests,
  camerasOn,
  expectScanning,
  mockCamera,
  refuseCamera,
  showQr,
} from './fakeCamera'
import { GUEST_STORAGE_KEY, INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  HOME_TITLE,
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  openSosByHolding,
  toastRegion,
} from './helpers'
import {
  ELINA,
  kinRow,
  LAURA,
  LAURA_TOKEN,
  mockKinServer,
  MY_NEW_TOKEN,
  MY_TOKEN,
  type KinServer,
} from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * My QR (M3 task 3b, RK-159) against a fake Supabase and a fake camera that shows real QR codes.
 * Which links work for whom is tested in supabase/tests/kin_requests.test.sql.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const origin = (page: Page) => new URL(page.url()).origin
const riderLink = (page: Page, token: string) => `${origin(page)}/#rider=${token}`
const calls = (fn: string) => kin.calls.filter((call) => call.fn === fn).map((call) => call.body)

let kin: KinServer
/** Every address the page asks for, and every address it shows. */
let addresses: string[]

test.beforeEach(async ({ page }) => {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  kin = await mockKinServer(page, { kin: [kinRow(ELINA)] })
  await mockCamera(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  addresses = []
  page.on('request', (request) => addresses.push(request.url()))
})

/** The secret part of a link reaches no server in an address (a page's #… is never sent). */
test.afterEach(() => {
  const sent = addresses.map((address) => address.replace(/#.*$/, '')).join('\n')
  for (const token of [LAURA_TOKEN, MY_TOKEN, MY_NEW_TOKEN]) {
    expect(sent).not.toMatch(new RegExp(token, 'i'))
  }
})

/** Reads the QR as a camera would: from the pixels on the screen. */
async function qrOnScreen(page: Page): Promise<string> {
  const png = await page.locator('.qr-code').screenshot({ scale: 'css', animations: 'disabled' })
  const image = await page.evaluate(async (base64) => {
    const picture = new Image()
    picture.src = `data:image/png;base64,${base64}`
    await picture.decode()
    const canvas = document.createElement('canvas')
    canvas.width = picture.width
    canvas.height = picture.height
    const context = canvas.getContext('2d')!
    context.drawImage(picture, 0, 0)
    const { width, height, data } = context.getImageData(0, 0, canvas.width, canvas.height)
    return { width, height, data: Array.from(data) }
  }, png.toString('base64'))
  return decodeQR({ ...image, data: Uint8Array.from(image.data) })
}

async function openScan(page: Page) {
  await startSignedIn(page)
  await page.goto('/friends')
  await page.getByRole('link', { name: 'Scan', exact: true }).click()
  await expect(heading(page, 'Scan a QR')).toBeVisible()
}

test('My QR: the QR and nickname, Copy link, and a reset that asks first', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await startSignedIn(page)
  await page.goto('/friends')
  await page.getByRole('link', { name: 'My QR', exact: true }).click()
  await expect(heading(page, 'My QR')).toBeVisible()
  await expect(page.getByText('@rider_k7qm4x')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Your QR code' })).toBeVisible()
  expect(await qrOnScreen(page)).toBe(riderLink(page, MY_TOKEN))
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  await button(page, 'Copy link').click()
  await expect(toastRegion(page)).toContainText('Your link is copied.')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(riderLink(page, MY_TOKEN))

  await button(page, 'Reset my link').click()
  await expect(page.getByRole('dialog', { name: 'Reset your link?' })).toBeVisible()
  await expect(page.locator('.sheet')).toHaveClass(/is-open/)
  await button(page, 'Cancel').click()
  await expect(page.locator('.sheet')).not.toHaveClass(/is-open/)
  expect(calls('reset_rider_link')).toEqual([])
  expect(await qrOnScreen(page)).toBe(riderLink(page, MY_TOKEN))

  await button(page, 'Reset my link').click()
  await expect(page.locator('.sheet')).toHaveClass(/is-open/)
  await button(page, 'Reset').click()
  await expect(toastRegion(page)).toContainText('You have a new QR and link.')
  await expect(page.locator('.sheet')).not.toHaveClass(/is-open/)
  await expect.poll(() => qrOnScreen(page)).toBe(riderLink(page, MY_NEW_TOKEN))

  await button(page, 'Back').click()
  await expect(heading(page, 'Friends')).toBeVisible()
  expect(errors).toEqual([])
})

test("Scan: a rider's QR opens the rider; Add friend sends a request; Back goes to Friends", async ({
  page,
}) => {
  const errors = collectErrors(page)
  await openScan(page)
  await expectScanning(page)
  // (More than one on the dev server, where React starts every effect twice.)
  for (const asked of await cameraRequests(page)) {
    expect(asked).toMatchObject({ audio: false, video: { facingMode: { ideal: 'environment' } } })
  }
  expect(await camerasOn(page)).toBe(1)
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  await showQr(page, riderLink(page, LAURA_TOKEN))
  await expect(heading(page, 'Laura Vītola')).toBeVisible()
  // The token isn't in the address, and the camera is off.
  await expect(page).toHaveURL(`/friends/${LAURA.id}`)
  expect(await camerasOn(page)).toBe(0)
  // Scanning made nobody friends and asked for nothing yet.
  expect(kin.requests).toEqual([])
  expect(kin.kin).toHaveLength(1)

  await button(page, 'Add friend').click()
  await expect(toastRegion(page)).toContainText('Request sent to Laura Vītola.')
  expect(calls('send_kin_request')).toEqual([{ rider: LAURA.id, found_with: LAURA_TOKEN }])
  expect(kin.requests).toEqual([
    expect.objectContaining({ sender: RIDER.id, recipient: LAURA.id, status: 'pending' }),
  ])
  expect(kin.kin).toHaveLength(1)

  await button(page, 'Back').click()
  await expect(heading(page, 'Friends')).toBeVisible()
  expect(errors).toEqual([])
})

test('Scan: any other QR gets a message and is never opened', async ({ page }) => {
  await openScan(page)
  await expectScanning(page)
  const before = addresses.length
  for (const text of [
    'https://example.com/win-a-prize',
    `https://example.com/#rider=${LAURA_TOKEN}`,
    'tel:+37120000000',
  ]) {
    await showQr(page, text)
    await expect(page.getByText("That isn't a RoadKin rider's QR.")).toBeVisible()
    await showQr(page, null)
    await expect(page.getByText("That isn't a RoadKin rider's QR.")).toHaveCount(0)
  }
  await expect(page).toHaveURL('/friends/scan')
  expect(calls('rider_by_link')).toEqual([])
  expect(addresses.slice(before).filter((address) => /example\.com|tel:/.test(address))).toEqual([])
  expect(await camerasOn(page)).toBe(1)

  // And it still reads the right one.
  await showQr(page, riderLink(page, LAURA_TOKEN))
  await expect(heading(page, 'Laura Vītola')).toBeVisible()
})

test("Scan: a reset QR and the rider's own say so, and Scan again goes on", async ({ page }) => {
  await openScan(page)
  await expectScanning(page)
  await showQr(page, riderLink(page, 'ZZZZZZZZZZZZZZZZ'))
  await expect(page.getByText("This rider isn't available.")).toBeVisible()
  expect(await camerasOn(page)).toBe(0)
  await showQr(page, null)
  await button(page, 'Scan again').click()
  await expectScanning(page)

  await showQr(page, riderLink(page, MY_TOKEN))
  await expect(page.getByText("That's your own QR.")).toBeVisible()
  await expectTouchTargets(page)
})

test('Scan: a blocked camera says how to allow it, and offers the nickname search', async ({
  page,
}) => {
  await startSignedIn(page)
  await page.goto('/friends')
  await refuseCamera(page, 'NotAllowedError')
  await page.getByRole('link', { name: 'Scan', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText("RoadKin isn't allowed to use the camera.")
  await expect(page.getByText(/^Android: in Chrome/)).toContainText('allow localhost.')
  await expect(page.getByText(/^iPhone: /)).toBeVisible()
  // What reads QR codes isn't downloaded until the camera opens.
  expect(addresses.filter((address) => /qrDecoder/.test(address))).toEqual([])
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  // Allowed after all.
  await refuseCamera(page, null)
  await button(page, 'Try again').click()
  await expectScanning(page)
  expect(addresses.filter((address) => /qrDecoder/.test(address))).not.toEqual([])

  await refuseCamera(page, 'NotAllowedError')
  await button(page, 'Back').click()
  await page.getByRole('link', { name: 'Scan', exact: true }).click()
  await page.getByRole('link', { name: 'Find by nickname' }).click()
  await expect(page.getByRole('searchbox', { name: 'Name or nickname' })).toBeVisible()
})

test('Scan: leaving turns the camera off; SOS over it is never interrupted by a QR', async ({
  page,
}) => {
  await openScan(page)
  await expectScanning(page)
  await button(page, 'Back').click()
  await expect(heading(page, 'Friends')).toBeVisible()
  expect(await camerasOn(page)).toBe(0)

  await page.getByRole('link', { name: 'Scan', exact: true }).click()
  await expectScanning(page)
  await openSosByHolding(page)
  const sos = page.getByRole('dialog', { name: 'SOS' })
  await showQr(page, riderLink(page, LAURA_TOKEN))
  await page.waitForTimeout(1000)
  await expect(sos.getByRole('link', { name: 'Call 112' })).toBeVisible()
  expect(calls('rider_by_link')).toEqual([])
  expect(new URL(page.url()).pathname).toBe('/friends/scan')

  // SOS closed: now it reads the QR.
  await page.goBack()
  await expect(heading(page, 'Laura Vītola')).toBeVisible()
})

test("a rider's link opened before signing in waits through Sign in, then opens the rider", async ({
  page,
}) => {
  const errors = collectErrors(page)
  await page.goto(`/#rider=${LAURA_TOKEN}`)
  await expect(page).toHaveURL('/sign-in')
  expect(await page.evaluate(() => JSON.stringify(history.state))).not.toContain(LAURA_TOKEN)
  expect(kin.calls).toEqual([])

  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(RIDER.email)
  await page.getByLabel('Password', { exact: true }).fill('right-password')
  await button(page, 'Sign in & ride').click()
  await expect(heading(page, 'Laura Vītola')).toBeVisible()
  await expect(page).toHaveURL(`/friends/${LAURA.id}`)
  expect(calls('rider_by_link')).toContainEqual({ link_token: LAURA_TOKEN })
  expect(kin.requests).toEqual([])

  // A reload still knows how she was found; Add friend sends a request.
  await page.reload()
  await expect(heading(page, 'Laura Vītola')).toBeVisible()
  await button(page, 'Add friend').click()
  await expect(toastRegion(page)).toContainText('Request sent to Laura Vītola.')
  expect(calls('send_kin_request')).toEqual([{ rider: LAURA.id, found_with: LAURA_TOKEN }])

  // Answered: Home stays Home.
  await page.getByRole('link', { name: 'Home' }).click()
  await expect(heading(page, HOME_TITLE)).toBeVisible()
  expect(errors).toEqual([])
})

test("a guest's link waits for sign-in; one that no longer works says only that", async ({
  page,
}) => {
  await page.addInitScript((key) => localStorage.setItem(key, '1'), GUEST_STORAGE_KEY)
  await page.goto('/#rider=ZZZZZZZZZZZZZZZZ')
  await expect(
    page.getByText('Sign in to see the rider whose link you opened. It waits here until you do.'),
  ).toBeVisible()
  expect(page.url()).not.toContain('ZZZZ')
  await page.getByRole('link', { name: 'Quest' }).click()
  await expect(heading(page, 'Quest')).toBeVisible()

  await page.goto('/sign-in')
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(RIDER.email)
  await page.getByLabel('Password', { exact: true }).fill('right-password')
  await button(page, 'Sign in & ride').click()
  await expect(heading(page, "This rider isn't available.")).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await button(page, 'Back').click()
  await expect(heading(page, 'Friends')).toBeVisible()
})

test("a blocked rider's link isn't available, exactly like one that was reset", async ({
  page,
}) => {
  kin.blocked.push({ rider: LAURA, blocked_at: '2026-12-07T09:00:00Z' })
  await startSignedIn(page)
  await page.goto(`/#rider=${LAURA_TOKEN}`)
  await expect(heading(page, "This rider isn't available.")).toBeVisible()
  const blocked = await page.locator('.screen').innerText()
  await page.goto('about:blank')
  await page.goto('/#rider=ZZZZZZZZZZZZZZZZ')
  await expect(heading(page, "This rider isn't available.")).toBeVisible()
  expect(await page.locator('.screen').innerText()).toBe(blocked)
})

test('a link opened in the app that is already open works too, and leaves the address', async ({
  page,
}) => {
  await startSignedIn(page)
  await page.goto('/')
  await expect(heading(page, HOME_TITLE)).toBeVisible()
  await page.evaluate((token) => {
    window.location.hash = `#rider=${token}`
  }, LAURA_TOKEN)
  await expect(heading(page, 'Laura Vītola')).toBeVisible()
  await expect(page).toHaveURL(`/friends/${LAURA.id}`)
  await page.goBack()
  expect(page.url()).not.toContain(LAURA_TOKEN)
})
