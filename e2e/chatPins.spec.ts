import { expect, test, type Page } from '@playwright/test'
import { chatRow, messageRow, mockChatServer, type ChatRow, type MessageRow } from './chatMock'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { groupRow, mockGroupsServer } from './groupsMock'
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
import { kinRow, LAURA, mockKinServer } from './kinMock'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * Location pins in direct messages (M9b task 2, D83): Share my location reads the phone only on a
 * tap, shows the place on a map, and sends one reading; a friend's pin shows Directions until its
 * 3 hours are up, then only that a location was shared. Who reads a pin's place, and for how long,
 * are the database's rules (supabase/tests/chat_pins.test.sql).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const sheet = (page: Page) => page.getByRole('dialog')
const bubble = (page: Page, body: string) =>
  page.locator('.chat-msg__bubble').filter({ hasText: body })
const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString()

const FRIEND_CHAT = (extra: Partial<ChatRow> = {}) =>
  chatRow({
    id: 'c2',
    kind: 'friend',
    title: LAURA.display_name ?? 'Laura',
    group_id: null,
    rider_id: LAURA.id,
    my_role: null,
    ...extra,
  })
const GROUP_CHAT = chatRow({ id: 'c1', title: 'Vidzemes vilki', group_id: 'g1' })

const LAURAS_PINS: MessageRow[] = [
  messageRow({
    id: 7,
    sender_id: LAURA.id,
    display_name: LAURA.display_name,
    body: null,
    kind: 'pin',
    created_at: hoursFromNow(-4),
  }),
  messageRow({
    id: 8,
    sender_id: LAURA.id,
    display_name: LAURA.display_name,
    body: null,
    kind: 'pin',
    pin_lat: 56.95,
    pin_lng: 24.11,
    pin_accuracy_m: 25,
    pin_until: hoursFromNow(2),
    created_at: hoursFromNow(-1),
  }),
]

async function start(
  page: Page,
  {
    lang = 'en',
    chats = [GROUP_CHAT, FRIEND_CHAT()],
    messages = { c1: [], c2: [] } as Record<string, MessageRow[]>,
    extras = true,
    groupExtras = false,
  } = {},
) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockKinServer(page, { kin: [kinRow(LAURA)] })
  await mockGroupsServer(page, {
    groups: [groupRow({ id: 'g1', name: 'Vidzemes vilki', my_status: 'member' })],
  })
  const server = await mockChatServer(page, { chats, messages, extras, groupExtras })
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return server
}

test('Share my location: one reading on a tap, shown on a map, then sent', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 56.9496, longitude: 24.1052, accuracy: 12 })
  const server = await start(page)
  await page.goto('/chat/c2')
  await page.getByRole('button', { name: 'Share my location' }).click()
  await expect(sheet(page)).toContainText(
    `${LAURA.display_name} sees where you are now for 3 hours`,
  )
  await expect(sheet(page)).toContainText("It is one reading: it doesn't follow you.")

  await sheet(page).getByRole('button', { name: 'Find my position' }).click()
  await expect(sheet(page).locator('.route-map__canvas canvas')).toBeVisible()
  await expect(sheet(page)).toContainText('Accurate to about 12 m')
  // Nothing is sent until the rider says so.
  expect(server.calls.some((call) => call.fn === 'send_pin')).toBe(false)

  await sheet(page).getByRole('button', { name: 'Send location' }).click()
  // The sheet closes: inert and off screen.
  await expect(sheet(page)).toHaveAttribute('inert', '')
  expect(server.calls.filter((call) => call.fn === 'send_pin').map((call) => call.body)).toEqual([
    { conversation: 'c2', lat: 56.9496, lng: 24.1052, accuracy: 12 },
  ])
  const mine = bubble(page, 'Shared location')
  await expect(mine).toContainText('Shown until')
  // Directions are for the friend, not for the rider's own place.
  await expect(mine.getByRole('link', { name: 'Directions' })).toHaveCount(0)

  await page.goto('/chat')
  await expect(
    page.getByRole('link', { name: new RegExp(LAURA.display_name ?? '') }),
  ).toContainText('You: Location shared')
  expect(errors).toEqual([])
})

test("a friend's pin: Directions while it is shown, then only that it was shared", async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page, { messages: { c1: [], c2: LAURAS_PINS } })
  await page.goto('/chat/c2')
  const shown = bubble(page, 'Shared location')
  await expect(shown).toContainText('Accurate to about 25 m')
  await expect(shown.getByRole('link', { name: 'Directions' })).toHaveAttribute(
    'href',
    'https://www.google.com/maps/dir/?api=1&destination=56.950000,24.110000',
  )
  await expect(bubble(page, 'Location shared (no longer shown)')).toBeVisible()

  // A pin's options: nothing to copy; Report, which keeps only that a location was shared.
  await shown.click({ button: 'right' })
  await expect(sheet(page)).toContainText('Location shared')
  await expect(sheet(page).getByRole('button', { name: 'Copy' })).toHaveCount(0)
  await expect(sheet(page).getByRole('button', { name: 'Report' })).toBeVisible()
  expect(errors).toEqual([])
})

test('the rider takes back their own pin by deleting it', async ({ page }) => {
  await start(page, {
    messages: {
      c1: [],
      c2: [
        messageRow({
          id: 9,
          sender_id: RIDER.id,
          display_name: 'Anna Ozola',
          body: null,
          kind: 'pin',
          pin_lat: 56.95,
          pin_lng: 24.11,
          pin_accuracy_m: 10,
          pin_until: hoursFromNow(3),
        }),
      ],
    },
  })
  await page.goto('/chat/c2')
  await bubble(page, 'Shared location').click({ button: 'right' })
  await sheet(page)
    .getByRole('button', { name: text('en', 'chat.actions.delete'), exact: true })
    .click()
  await sheet(page)
    .getByRole('button', { name: text('en', 'chat.actions.deleteConfirm') })
    .click()
  await expect(page.locator('.chat-msg--deleted')).toHaveCount(1)
  await expect(page.getByText('Shared location')).toHaveCount(0)
})

test('no Share my location in a group chat while its switch is off, as it starts', async ({
  page,
}) => {
  await start(page)
  await page.goto('/chat/c1')
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Share my location' })).toHaveCount(0)
})

test('in a group, a warning first, and a second tap before the whole group sees the place (M9b task 5)', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await fakeOpenFreeMap(context)
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 56.9496, longitude: 24.1052, accuracy: 12 })
  const server = await start(page, { groupExtras: true })
  await page.goto('/chat/c1')
  await page.getByRole('button', { name: 'Share my location' }).click()
  await expect(sheet(page)).toContainText(
    'Everyone in Vidzemes vilki sees where you are now for 3 hours',
  )
  await expect(sheet(page)).toContainText(
    "This goes to the whole group, also riders you don't know.",
  )
  await sheet(page).getByRole('button', { name: 'Find my position' }).click()
  await sheet(page).getByRole('button', { name: 'Send to the group' }).click()
  // The first tap only asks again.
  expect(server.calls.some((call) => call.fn === 'send_pin')).toBe(false)
  await sheet(page).getByRole('button', { name: 'Yes, send to everyone in Vidzemes vilki' }).click()
  await expect(sheet(page)).toHaveAttribute('inert', '')
  expect(server.calls.filter((call) => call.fn === 'send_pin').map((call) => call.body)).toEqual([
    { conversation: 'c1', lat: 56.9496, lng: 24.1052, accuracy: 12 },
  ])
  await expect(
    page.locator('.chat-msg__bubble').filter({ hasText: 'Shared location' }),
  ).toBeVisible()
  expect(errors).toEqual([])
})

test('no Share my location while its switch is off', async ({ page }) => {
  await start(page, { extras: false })
  await page.goto('/chat/c2')
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Share my location' })).toHaveCount(0)
})

test('with location off, the sheet says so and sends nothing', async ({ page }) => {
  await page.addInitScript(() => {
    // As a phone where RoadKin's location is off.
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
  await page.goto('/chat/c2')
  await page.getByRole('button', { name: 'Share my location' }).click()
  await sheet(page).getByRole('button', { name: 'Find my position' }).click()
  await expect(sheet(page)).toContainText("Location is off for RoadKin in this phone's settings.")
  expect(server.calls.some((call) => call.fn === 'send_pin')).toBe(false)
})

for (const lang of LANGUAGE_CODES) {
  test(`location pins fit a phone (${lang})`, async ({ page, context }, testInfo) => {
    await fakeOpenFreeMap(context)
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation({ latitude: 56.9496, longitude: 24.1052, accuracy: 240 })
    await start(page, { lang, messages: { c1: [], c2: LAURAS_PINS }, groupExtras: true })
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`), fullPage: true })
      await expectSosOnScreen(page)
    }

    await page.goto('/chat/c2')
    await expect(page.getByText(text(lang, 'chat.pin.expired'))).toBeVisible()
    await fits('pins')

    await page.getByRole('button', { name: text(lang, 'chat.pin.share') }).click()
    await sheet(page)
      .getByRole('button', { name: text(lang, 'chat.pin.find') })
      .click()
    await expect(sheet(page).locator('.route-map__canvas canvas')).toBeVisible()
    await expect(
      sheet(page).getByText(text(lang, 'chat.pin.rough_other').replace('{{count}}', '240')),
    ).toBeVisible()
    await fits('share')

    // A group's warning is longer.
    await page.goto('/chat/c1')
    await page.getByRole('button', { name: text(lang, 'chat.pin.share') }).click()
    await expect(sheet(page).getByText(text(lang, 'chat.pin.groupWarning'))).toBeVisible()
    await fits('share-group')
  })
}
