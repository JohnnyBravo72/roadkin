import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { collectErrors, openSosByHolding, startInLanguage } from './helpers'
import { mockKinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * The SOS sheet (M6 task 5, RK-003, RK-200, RK-088, RK-211, D35, D51): Call 112 first in every
 * state, the position only on this phone, and medical information that never leaves it.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

/** The example in the Plus Code documentation. */
const PLACE = { latitude: 47.36559, longitude: 8.524997, accuracy: 12 }
const sheet = (page: Page) => page.getByRole('dialog', { name: 'SOS' })
const call112 = (page: Page) => sheet(page).getByRole('link', { name: 'Call 112' })
const choose = (page: Page, name: string) =>
  sheet(page).getByRole('button', { name, exact: true }).click()

async function start(page: Page) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockKinServer(page, {})
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, 'en')
  await startSignedIn(page)
}

/** Call 112 is the first control after Close, whole on the screen without scrolling. */
async function expectCallFirst(page: Page) {
  await expect(call112(page)).toHaveAttribute('href', 'tel:112')
  await expect(call112(page)).toBeInViewport({ ratio: 1 })
  expect((await call112(page).boundingBox())!.height).toBeGreaterThanOrEqual(54)
  const first = await sheet(page).evaluate(
    (el) => el.querySelector('.sheet__body a, .sheet__body button')?.textContent,
  )
  expect(first).toBe('Call 112')
}

test('Call 112 is first in every state, and large and red unless nobody is hurt', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page)
  await page.goto('/')
  await openSosByHolding(page)

  const red = /btn-sos/
  await expect(call112(page)).toHaveClass(red)
  await expectCallFirst(page)
  for (const [name, isRed] of [
    ['Accident', true],
    ['Breakdown', false],
    ['Out of fuel', false],
    // Until the rider answers, someone may be hurt.
    ['Something else', true],
  ] as const) {
    await choose(page, name)
    if (isRed) await expect(call112(page)).toHaveClass(red)
    else await expect(call112(page)).not.toHaveClass(red)
    await expectCallFirst(page)
  }
  await choose(page, 'No')
  await expect(call112(page)).not.toHaveClass(red)
  await choose(page, 'Yes')
  await expect(call112(page)).toHaveClass(red)
  await expectCallFirst(page)
  // Nobody picked yet: it says so, and offers to choose (M6 task 6).
  await expect(sheet(page)).toContainText('Nobody gets your SOS yet.')
  expect(errors).toEqual([])
})

test('with location allowed the position shows by itself, follows the phone and copies', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation', 'clipboard-read', 'clipboard-write'])
  await context.setGeolocation(PLACE)
  await start(page)
  await page.goto('/')
  await openSosByHolding(page)
  await expect(sheet(page)).toContainText('47.36559, 8.52500')
  await expect(sheet(page)).toContainText('8FVC9G8F+6X')
  await expect(sheet(page)).toContainText('Within about 12 m')

  await sheet(page).getByRole('button', { name: 'Copy position' }).click()
  await expect(sheet(page)).toContainText('Copied.')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('8FVC9G8F+6X')

  await context.setGeolocation({ ...PLACE, latitude: 47.3668 })
  await expect(sheet(page)).toContainText('47.36680, 8.52500')
})

test('the phone asks for location only after a tap, never over Call 112 by itself', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { asked: number }
    w.asked = 0
    navigator.permissions.query = async () => ({ state: 'prompt' }) as PermissionStatus
    navigator.geolocation.watchPosition = (_found, failed) => {
      w.asked += 1
      setTimeout(() => failed?.({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError), 0)
      return 1
    }
  })
  await start(page)
  await page.goto('/')
  await openSosByHolding(page)
  const asked = () => page.evaluate(() => (window as unknown as { asked: number }).asked)
  await expect(sheet(page).getByRole('button', { name: 'Show my position' })).toBeVisible()
  expect(await asked()).toBe(0)

  await sheet(page).getByRole('button', { name: 'Show my position' }).click()
  await expect(sheet(page)).toContainText('Location is off for RoadKin')
  expect(await asked()).toBe(1)
})

test('medical information shows in the sheet, never leaves the phone, and goes on sign-out', async ({
  page,
}) => {
  const sent: string[] = []
  page.on('request', (request) => {
    sent.push(`${request.url()} ${request.postData() ?? ''}`)
  })
  await start(page)
  await page.goto('/settings/sos/medical')
  await page.getByRole('button', { name: 'AB−', exact: true }).click()
  await page.getByLabel('Notes').fill('Penicillin allergy')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved on this phone.')).toBeVisible()

  await page.goto('/')
  await openSosByHolding(page)
  await expect(sheet(page)).toContainText('Blood type AB−')
  await expect(sheet(page)).toContainText('Penicillin allergy')
  await page.keyboard.press('Escape')

  await page.goto('/settings/account')
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('roadkin.medical'))).toBeNull()
  const everything = decodeURIComponent(sent.join('\n').replaceAll('%', '%25'))
  expect(everything).not.toMatch(/penicillin|AB−|AB%E2/i)
})
