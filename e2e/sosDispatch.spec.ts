import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  openSosByHolding,
  startInLanguage,
  text,
  toastRegion,
} from './helpers'
import { ELINA, kinRow, LAURA, mockKinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockSosServer, pick, type HelpRow, type SosServer } from './sosMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * SOS to the friends a rider picked (M6 task 6, RK-087, RK-201, RK-210; the project owner's rules
 * of 22 Dec 2026): Who gets my SOS, Riders who may alert me, sending from the SOS sheet and how it
 * stands, a friend's help screen, and the nudge to pick friends. Who gets it, the place only while
 * it is active and never across a block are the database's rules (supabase/tests/sos.test.sql).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

/** The example in the Plus Code documentation. */
const PLACE = { latitude: 47.36559, longitude: 8.524997, accuracy: 12 }
const sheet = (page: Page) => page.getByRole('dialog', { name: 'SOS' })
const LAURA_NAME = LAURA.display_name ?? 'Laura'

const HELP: HelpRow = {
  id: 's1',
  rider_id: LAURA.id,
  display_name: LAURA_NAME,
  avatar_path: null,
  bike_model: 'Monster 821',
  category: 'breakdown',
  urgent: false,
  status: 'active',
  lat: 56.9496,
  lng: 24.1052,
  accuracy_m: 12,
  plus_code: '9G86WXX2+22',
  created_at: '2026-12-22T09:00:00Z',
  ended_at: null,
  my_answer: null,
  my_eta_min: null,
}

async function start(
  page: Page,
  sos: Parameters<typeof mockSosServer>[1] = {},
  lang = 'en',
): Promise<SosServer> {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockKinServer(page, { kin: [kinRow(LAURA), kinRow(ELINA)] })
  const server = await mockSosServer(page, sos)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return server
}

test('Who gets my SOS: a friend is picked and told; one who said no stays on the list', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const server = await start(page, { picks: [pick(ELINA.id, true)] })
  await page.goto('/settings/sos')
  await page.getByRole('link', { name: 'Who gets my SOS' }).click()
  await expect(page).toHaveURL(/\/settings\/sos\/friends$/)

  const elina = page.getByRole('listitem').filter({ hasText: ELINA.display_name ?? '' })
  await expect(elina).toContainText('Said no. Only they can change that.')
  await expect(elina.getByRole('button')).toHaveCount(0)

  await page.getByRole('button', { name: `Pick ${LAURA_NAME} for your SOS` }).click()
  await expect(toastRegion(page)).toContainText(`${LAURA_NAME} gets your SOS and is told.`)
  expect(
    server.calls.filter((call) => call.fn === 'add_sos_friend').map((call) => call.body),
  ).toEqual([{ friend: LAURA.id }])
  await expect(
    page.getByRole('button', { name: `Remove ${LAURA_NAME} from your SOS` }),
  ).toBeVisible()
  expect(errors).toEqual([])
})

test('Riders who may alert me: saying no takes a second tap, and can be taken back', async ({
  page,
}) => {
  const server = await start(page, {
    riders: [
      {
        rider_id: LAURA.id,
        display_name: LAURA_NAME,
        avatar_path: null,
        picked_at: '2026-12-21T10:00:00Z',
        opted_out: false,
      },
    ],
  })
  await page.goto('/settings/sos/alerted-by')
  const row = page.getByRole('listitem').filter({ hasText: LAURA_NAME })
  await expect(row).toContainText('You get their SOS')
  await row.getByRole('button', { name: `Say no: ${LAURA_NAME}` }).click()
  await row.getByRole('button', { name: 'Tap again to say no' }).click()
  await expect(toastRegion(page)).toContainText(`${LAURA_NAME} is told you won't get their SOS.`)
  await expect(row).toContainText('You said no')
  await row.getByRole('button', { name: `Take it back: ${LAURA_NAME}` }).click()
  await expect(toastRegion(page)).toContainText(`You get ${LAURA_NAME}'s SOS again.`)
  expect(server.calls.map((call) => call.fn)).toEqual(
    expect.arrayContaining(['opt_out_of_sos', 'undo_sos_opt_out']),
  )
})

test('Riders who may alert me: one tap picks a rider back, never by itself (D82)', async ({
  page,
}) => {
  const server = await start(page, {
    riders: [
      {
        rider_id: LAURA.id,
        display_name: LAURA_NAME,
        avatar_path: null,
        picked_at: '2026-12-21T10:00:00Z',
        opted_out: false,
      },
    ],
  })
  await page.goto('/settings/sos/alerted-by')
  const row = page.getByRole('listitem').filter({ hasText: LAURA_NAME })
  const back = row.getByRole('button', { name: `Also pick ${LAURA_NAME} to get my SOS` })
  await expect(back).toBeVisible()
  // Opening the screen changed nothing.
  expect(server.picks).toEqual([])
  expect(server.calls.map((call) => call.fn)).not.toContain('add_sos_friend')

  await back.click()
  await expect(toastRegion(page)).toContainText(`${LAURA_NAME} gets your SOS and is told.`)
  await expect(row).toContainText(`You get their SOS · ${LAURA_NAME} gets your SOS`)
  await expect(back).toHaveCount(0)
  expect(server.picks.map((row) => row.friend_id)).toEqual([LAURA.id])
})

test('the SOS sheet names who gets it, sends the place, and shows how it stands until I am OK', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(PLACE)
  const server = await start(page, { picks: [pick(LAURA.id)] })
  await page.goto('/')
  await openSosByHolding(page)
  await expect(sheet(page)).toContainText('It goes to the 1 friend you picked.')
  await sheet(page).getByRole('button', { name: 'Breakdown', exact: true }).click()
  await sheet(page).getByRole('button', { name: 'Ask my friends for help' }).click()

  await expect(sheet(page)).toContainText('Sent to 1 friend. It reached 1 phone.')
  const sent = server.calls.find((call) => call.fn === 'request_help')?.body
  expect(sent).toMatchObject({
    category: 'breakdown',
    someone_hurt: false,
    plus_code: '8FVC9G8F+6X',
  })
  expect(sent?.lat).toBeCloseTo(PLACE.latitude, 5)
  // Call 112 stays first, also after sending.
  await expect(sheet(page).getByRole('link', { name: 'Call 112' })).toBeVisible()

  await sheet(page).getByRole('button', { name: "I'm OK" }).click()
  await sheet(page).getByRole('button', { name: "Tap again: tell everyone I'm OK" }).click()
  await expect(toastRegion(page)).toContainText("Everyone it reached is told you're OK.")
  expect(server.calls.map((call) => call.fn)).toContain('end_sos')
})

test('with nobody picked the sheet says so, and one tap opens Who gets my SOS', async ({
  page,
}) => {
  await start(page)
  await page.goto('/')
  await openSosByHolding(page)
  await expect(sheet(page)).toContainText('Nobody gets your SOS yet.')
  await sheet(page).getByRole('button', { name: 'Choose who gets your SOS' }).click()
  await expect(page).toHaveURL(/\/settings\/sos\/friends$/)
})

test('a friend it reached: who, the place with Directions, and an answer with an ETA', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const server = await start(page, { help: { s1: HELP } })
  await page.goto('/help/s1')
  await expect(page.getByRole('heading', { name: `${LAURA_NAME} asks for help` })).toBeVisible()
  await expect(page.getByText('Monster 821')).toBeVisible()
  await expect(page.getByText('9G86WXX2+22')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Directions' })).toHaveAttribute('href', /56\.949600/)

  await page.getByRole('button', { name: '30 min' }).click()
  await expect(toastRegion(page)).toContainText('Your answer is sent.')
  expect(server.calls.find((call) => call.fn === 'answer_help_request')?.body).toEqual({
    sos: 's1',
    answer: 'coming',
    eta_min: 30,
  })
  await expect(page.getByText("You said you're coming, in about 30 min.")).toBeVisible()
  expect(errors).toEqual([])
})

test('once it has ended a friend reads that, without the place', async ({ page }) => {
  await start(page, {
    help: {
      s1: { ...HELP, status: 'ok', lat: null, lng: null, plus_code: null, accuracy_m: null },
    },
  })
  await page.goto('/help/s1')
  await expect(page.getByText(`${LAURA_NAME} is OK. This request has ended.`)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Directions' })).toHaveCount(0)
})

test("a request that wasn't sent to the rider can't be opened", async ({ page }) => {
  await start(page)
  await page.goto('/help/s9')
  await expect(page.getByRole('heading', { name: "This request can't be opened" })).toBeVisible()
})

test('Home nudges a rider with a friend and nobody picked; Not now keeps it away', async ({
  page,
}) => {
  await start(page)
  await page.goto('/')
  const nudge = page.getByRole('region', { name: 'Who gets your SOS?' })
  await expect(nudge).toBeVisible()
  await nudge.getByRole('button', { name: 'Not now' }).click()
  await expect(nudge).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: /Anna/ })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Who gets your SOS?' })).toHaveCount(0)
})

test('no nudge once someone is picked', async ({ page }) => {
  await start(page, { picks: [pick(LAURA.id)] })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Anna/ })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Who gets your SOS?' })).toHaveCount(0)
})

for (const lang of LANGUAGE_CODES) {
  test(`SOS to friends fits a phone (${lang})`, async ({ page }, testInfo) => {
    await start(page, { picks: [pick(ELINA.id, true)], help: { s1: HELP } }, lang)
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`), fullPage: true })
    }
    await page.goto('/settings/sos/friends')
    await expect(page.getByRole('heading', { name: text(lang, 'sosFriends.title') })).toBeVisible()
    await fits('friends')
    await page.goto('/help/s1')
    await expect(page.getByRole('link', { name: text(lang, 'help.directions') })).toBeVisible()
    await fits('help')
    await page.goto('/')
    await expect(page.getByRole('link', { name: text(lang, 'sosNudge.choose') })).toBeVisible()
    await fits('home')
  })
}
