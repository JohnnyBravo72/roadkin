import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  LANGUAGE_CODES,
  LANGUAGE_STORAGE_KEY,
  toastRegion,
} from './helpers'
import { expectNoMetadata, inspect, phonePhoto } from './phonePhoto'
import { MAX_PHOTO_BYTES, mockProfileServer, TAKEN_HANDLE, type ProfileServer } from './profileMock'
import { mockSupabaseAuth, RIDER } from './supabaseMock'

/**
 * Profile (M1 task 4: RK-024, RK-025, RK-026, RK-032) against a fake Supabase: nothing here
 * reaches the real project. The photo tests check what the app really uploads.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const heading = (page: Page, level: 1 | 2, name: string | RegExp) =>
  page.getByRole('heading', { level, name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const photoInput = (page: Page) => page.locator('input[type="file"]')
const OWN_PHOTO = new RegExp(`^${RIDER.id}/avatar-\\d{13}\\.webp$`)

test.beforeEach(async ({ page }) => {
  await mockSupabaseAuth(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
})

/** Signs in with a password and opens Home › Settings › Account and profile. */
async function signInToAccount(page: Page) {
  await page.goto('/sign-in')
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(RIDER.email)
  await page.getByLabel('Password', { exact: true }).fill('right-password')
  await button(page, 'Sign in & ride').click()
  await expect(heading(page, 1, 'Home')).toBeVisible()
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('link', { name: 'Account and profile' }).click()
  await expect(heading(page, 1, 'Account and profile')).toBeVisible()
}

async function openEditor(page: Page) {
  await page.getByRole('link', { name: 'Edit profile' }).click()
  await expect(heading(page, 1, 'Edit profile')).toBeVisible()
  await expect(page.getByLabel('Name', { exact: true })).toBeVisible()
}

/** What the rider's photo shows, once loaded. */
async function shownPhoto(page: Page, scope: string) {
  const img = page.locator(`${scope} .avatar img`)
  await expect(img).toHaveAttribute('src', /^blob:/)
  return img
}

let server: ProfileServer

test.describe('profile (390×844)', () => {
  test('a new rider adds name, motorcycle, fuel range and a phone photo: the upload is a 512 px square, the right way up, with no EXIF or GPS', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    server = await mockProfileServer(page)
    await signInToAccount(page)
    await expect(heading(page, 2, 'No name yet')).toBeVisible()
    await expect(page.getByText('Only you and your friends see your profile')).toBeVisible()
    await openEditor(page)

    const photo = await phonePhoto(page)
    // The test photo really carries what must not leave the phone.
    expect(photo.includes(Buffer.from('RoadKinTestCam', 'latin1'))).toBe(true)
    expect(photo.includes(Buffer.from('Exif\0\0', 'latin1'))).toBe(true)
    await photoInput(page).setInputFiles({
      name: 'IMG_2041.jpg',
      mimeType: 'image/jpeg',
      buffer: photo,
    })
    await shownPhoto(page, '.photo-picker')
    await expect(button(page, 'Change photo')).toBeVisible()

    await page.getByLabel('Name', { exact: true }).fill('Mārtiņš Ozols')
    await page.getByLabel('Motorcycle', { exact: true }).fill('Adventure tourer 1250')
    await page.getByLabel('Range on a full tank', { exact: true }).fill('420')
    await button(page, 'Save').click()

    await expect(toastRegion(page)).toContainText('Profile saved.')
    await expect(heading(page, 1, 'Account and profile')).toBeVisible()
    await expect(heading(page, 2, 'Mārtiņš Ozols')).toBeVisible()
    await expect(page.getByText('Adventure tourer 1250')).toBeVisible()
    await expect(page.getByText('Only you and your friends see your profile')).toBeVisible()
    await shownPhoto(page, '.profile-card')

    // What reached Storage.
    expect(server.uploads).toHaveLength(1)
    const [upload] = server.uploads
    expect(upload.path).toMatch(OWN_PHOTO)
    expect(upload.contentType).toBe('image/webp')
    expect(upload.bytes.length).toBeLessThanOrEqual(MAX_PHOTO_BYTES)
    expectNoMetadata(upload.bytes)
    expect(await inspect(page, upload.bytes, upload.contentType)).toEqual({
      width: 512,
      height: 512,
      upper: 'red',
      lower: 'blue',
    })
    // ...and the profile.
    expect(server.row).toMatchObject({
      display_name: 'Mārtiņš Ozols',
      bike_model: 'Adventure tourer 1250',
      fuel_range_km: 420,
      avatar_path: upload.path,
    })
    // Edit profile saves only what it shows: who sees what is Settings › Privacy.
    expect(Object.keys(server.saves[0]).sort()).toEqual([
      'avatar_path',
      'bike_model',
      'display_name',
      'fuel_range_km',
    ])
    expect(errors).toEqual([])
  })

  test('where the browser cannot make WebP (Safari), the photo goes up as JPEG, still without metadata', async ({
    page,
  }) => {
    // Like Safari: asked for WebP, a canvas makes PNG instead.
    await page.addInitScript(() => {
      const toBlob = HTMLCanvasElement.prototype.toBlob
      HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
        toBlob.call(this, callback, type === 'image/webp' ? 'image/png' : type, quality)
      }
    })
    server = await mockProfileServer(page)
    await signInToAccount(page)
    await openEditor(page)
    await photoInput(page).setInputFiles({
      name: 'IMG_2042.jpg',
      mimeType: 'image/jpeg',
      buffer: await phonePhoto(page),
    })
    await shownPhoto(page, '.photo-picker')
    await button(page, 'Save').click()
    await expect(heading(page, 1, 'Account and profile')).toBeVisible()

    const [upload] = server.uploads
    expect(upload.path).toMatch(new RegExp(`^${RIDER.id}/avatar-\\d{13}\\.jpg$`))
    expect(upload.contentType).toBe('image/jpeg')
    expectNoMetadata(upload.bytes)
    expect(await inspect(page, upload.bytes, upload.contentType)).toEqual({
      width: 512,
      height: 512,
      upper: 'red',
      lower: 'blue',
    })
  })

  test('a new photo replaces the old one: a new name, the old file and any leftover deleted', async ({
    page,
  }) => {
    const photo = { bytes: Buffer.from('old photo'), contentType: 'image/webp' }
    const oldPath = `${RIDER.id}/avatar-1764000000000.webp`
    const leftover = `${RIDER.id}/avatar-1764000000500.webp`
    server = await mockProfileServer(
      page,
      { display_name: 'Mārtiņš', avatar_path: oldPath },
      { [oldPath]: photo, [leftover]: photo },
    )
    await signInToAccount(page)
    await openEditor(page)
    await shownPhoto(page, '.photo-picker')
    await photoInput(page).setInputFiles({
      name: 'new.jpg',
      mimeType: 'image/jpeg',
      buffer: await phonePhoto(page),
    })
    // Straight away, while the new photo is still being made: Save waits for it.
    await button(page, 'Save').click()
    await expect(heading(page, 1, 'Account and profile')).toBeVisible()

    expect(server.uploads).toHaveLength(1)
    const newPath = server.uploads[0].path
    expect(newPath).toMatch(OWN_PHOTO)
    expect(newPath).not.toBe(oldPath)
    expect(server.row.avatar_path).toBe(newPath)
    expect([...server.files.keys()]).toEqual([newPath])
  })

  test('Remove photo: the profile shows the helmet and the file is deleted', async ({ page }) => {
    const oldPath = `${RIDER.id}/avatar-1764000000000.webp`
    server = await mockProfileServer(
      page,
      { display_name: 'Mārtiņš', avatar_path: oldPath },
      { [oldPath]: { bytes: Buffer.from('photo'), contentType: 'image/webp' } },
    )
    await signInToAccount(page)
    await openEditor(page)
    await button(page, 'Remove photo').click()
    await expect(page.getByRole('img', { name: 'No photo yet' })).toBeVisible()
    await button(page, 'Save').click()

    await expect(heading(page, 1, 'Account and profile')).toBeVisible()
    await expect(page.locator('.profile-card .avatar img')).toHaveCount(0)
    expect(server.row.avatar_path).toBeNull()
    expect(server.files.size).toBe(0)
  })

  test('photos that cannot be used are explained and nothing is uploaded', async ({ page }) => {
    server = await mockProfileServer(page)
    await signInToAccount(page)
    await openEditor(page)
    const alert = page.getByRole('alert')

    await photoInput(page).setInputFiles({
      name: 'loop.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from('GIF89a'),
    })
    await expect(alert).toHaveText('Choose a JPEG, PNG, WebP or HEIC photo.')

    await photoInput(page).setInputFiles({
      name: 'huge.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.alloc(20 * 1024 * 1024 + 1),
    })
    await expect(alert).toHaveText('That photo is over 20 MB. Choose a smaller one.')

    await photoInput(page).setInputFiles({
      name: 'broken.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('not really a photo'),
    })
    await expect(alert).toHaveText(
      "We couldn't open that photo. Choose another one, or save it as JPEG first.",
    )
    await expect(button(page, 'Choose photo')).toBeVisible()
    expect(server.uploads).toEqual([])
  })

  test('a save that fails keeps the form, and the photo it uploaded is deleted again', async ({
    page,
  }) => {
    server = await mockProfileServer(page)
    await signInToAccount(page)
    await openEditor(page)
    await photoInput(page).setInputFiles({
      name: 'ride.jpg',
      mimeType: 'image/jpeg',
      buffer: await phonePhoto(page),
    })
    await shownPhoto(page, '.photo-picker')
    server.failNextSave()
    await button(page, 'Save').click()

    await expect(page.getByRole('alert')).toHaveText(
      'No connection. Check your internet and try again.',
    )
    await expect(heading(page, 1, 'Edit profile')).toBeVisible()
    expect(server.uploads).toHaveLength(1)
    await expect.poll(() => server.files.size).toBe(0)
    expect(server.row.avatar_path).toBeNull()

    // Trying again works.
    await button(page, 'Save').click()
    await expect(heading(page, 1, 'Account and profile')).toBeVisible()
    expect(server.row.avatar_path).toMatch(OWN_PHOTO)
    expect(server.files.size).toBe(1)
  })

  test('a fuel range out of bounds is explained and nothing is saved', async ({ page }) => {
    server = await mockProfileServer(page)
    await signInToAccount(page)
    await openEditor(page)
    const fuel = page.getByLabel('Range on a full tank', { exact: true })
    await fuel.fill('2500')
    await button(page, 'Save').click()
    await expect(page.getByRole('alert')).toHaveText(
      'Enter a range from 1 to 2000 km, or leave it empty.',
    )
    await expect(fuel).toBeFocused()
    expect(server.row.fuel_range_km).toBeNull()
  })

  test('the @handle: a taken one is explained and nothing is saved; a free one shows on the card, then waits 30 days', async ({
    page,
  }) => {
    server = await mockProfileServer(page, { display_name: 'Mārtiņš' })
    await signInToAccount(page)
    await expect(page.getByText('@rider_k7qm4x')).toBeVisible()
    await openEditor(page)
    const handle = page.getByLabel('@handle', { exact: true })
    await expect(handle).toHaveValue('rider_k7qm4x')

    await handle.fill(TAKEN_HANDLE)
    await button(page, 'Save').click()
    await expect(page.getByRole('alert')).toHaveText('That @handle is taken. Choose another one.')
    await expect(handle).toBeFocused()
    expect(server.saves).toEqual([])

    await handle.fill('@Martins.O')
    await button(page, 'Save').click()
    await expect(heading(page, 1, 'Account and profile')).toBeVisible()
    await expect(page.getByText('@martins.o')).toBeVisible()
    expect(server.row.handle).toBe('martins.o')

    await openEditor(page)
    await expect(handle).not.toBeEditable()
    await expect(page.getByText(/^You can change it again on /)).toBeVisible()
  })

  test('Settings › Privacy: a pick is saved at once, and the card says who sees the profile', async ({
    page,
  }) => {
    server = await mockProfileServer(page, { display_name: 'Mārtiņš' })
    await signInToAccount(page)
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('link', { name: 'Privacy', exact: true }).click()
    await expect(heading(page, 1, 'Privacy')).toBeVisible()

    await page.getByRole('link', { name: /Who can find me/ }).click()
    await expect(page.getByRole('radio', { name: /^Only by my @handle or QR/ })).toBeChecked()
    await page.getByRole('radio', { name: /^Nobody/ }).check()
    await expect(toastRegion(page)).toHaveText('Saved.')
    expect(server.saves).toEqual([{ findable_by: 'nobody' }])
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page.getByRole('link', { name: /Who can find me/ })).toContainText('Nobody')

    await page.getByRole('link', { name: /My profile/ }).click()
    await page.getByRole('radio', { name: /^Signed-in riders/ }).check()
    await expect
      .poll(() => server.saves)
      .toEqual([{ findable_by: 'nobody' }, { profile_visibility: 'public' }])
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('link', { name: 'Account and profile' }).click()
    await expect(page.getByText('Signed-in riders see your profile')).toBeVisible()
  })
})

for (const lang of LANGUAGE_CODES) {
  test(`Account and profile and Edit profile fit at 390×844 with 44 px touch targets (${lang})`, async ({
    page,
  }) => {
    const errors = collectErrors(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const photoPath = `${RIDER.id}/avatar-1764000000000.jpg`
    server = await mockProfileServer(
      page,
      {
        display_name: 'Mārtiņš Ozols',
        bike_model: 'Adventure tourer 1250',
        fuel_range_km: 420,
        avatar_path: photoPath,
      },
      { [photoPath]: { bytes: await phonePhoto(page), contentType: 'image/jpeg' } },
    )
    await signInToAccount(page)
    // Signed in: now the same rider in this language.
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      [LANGUAGE_STORAGE_KEY, lang],
    )

    for (const path of ['/settings/account', '/settings/profile']) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await expect(
        page.locator(path === '/settings/account' ? '.profile-card h2' : '.profile-form'),
      ).toBeVisible()
      await shownPhoto(page, path === '/settings/account' ? '.profile-card' : '.photo-picker')
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectTouchTargets(page)
    }
    expect(errors).toEqual([])
  })
}
