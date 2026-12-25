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
import { expectNoMetadata, inspect, phonePhoto, storedPhoto } from './phonePhoto'
import { mockProfileServer, type StoredFile } from './profileMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * Photos in direct messages (M9b task 4, D83): a photo from the camera or the gallery is made again
 * on the phone (the right way up, at most 1600 px, no place or camera details), shown, then sent
 * with a small preview; the chat shows the preview and a tap opens the photo. Who reads the files,
 * the 30 a day and what deletes them are the database's rules (supabase/tests/chat_photos.test.sql).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const sheet = (page: Page) => page.getByRole('dialog')
const LAURAS_PHOTO = `${LAURA.id}/00000000-0000-4000-8000-0000000000f1.jpg`
const LAURAS_PREVIEW = `${LAURA.id}/00000000-0000-4000-8000-0000000000f1-preview.jpg`

const FRIEND_CHAT: ChatRow = chatRow({
  id: 'c2',
  kind: 'friend',
  title: LAURA.display_name ?? 'Laura',
  group_id: null,
  rider_id: LAURA.id,
  my_role: null,
})
const GROUP_CHAT = chatRow({ id: 'c1', title: 'Vidzemes vilki', group_id: 'g1' })

const photoRow = (extra: Partial<MessageRow> & Pick<MessageRow, 'id' | 'sender_id'>) =>
  messageRow({
    body: null,
    kind: 'photo',
    photo_path: LAURAS_PHOTO,
    photo_preview_path: LAURAS_PREVIEW,
    photo_width: 1200,
    photo_height: 900,
    ...extra,
  })

/** Laura's photo as the app stored it: made in this page before it navigates. */
async function laurasFiles(page: Page): Promise<[string, StoredFile][]> {
  return [
    [LAURAS_PHOTO, { bytes: await storedPhoto(page, 1200, 900), contentType: 'image/jpeg' }],
    [LAURAS_PREVIEW, { bytes: await storedPhoto(page, 480, 360), contentType: 'image/jpeg' }],
  ]
}

async function start(
  page: Page,
  {
    lang = 'en',
    messages = { c1: [], c2: [] } as Record<string, MessageRow[]>,
    extras = true,
    groupExtras = false,
    files = [] as [string, StoredFile][],
  } = {},
) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockKinServer(page, { kin: [kinRow(LAURA)] })
  await mockGroupsServer(page, {
    groups: [groupRow({ id: 'g1', name: 'Vidzemes vilki', my_status: 'member' })],
  })
  const server = await mockChatServer(page, {
    chats: [GROUP_CHAT, FRIEND_CHAT],
    messages,
    extras,
    groupExtras,
    files,
  })
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return server
}

async function choosePhoto(page: Page, lang = 'en') {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: text(lang, 'chat.photo.choose') }).click()
  await (
    await chooser
  ).setFiles({ name: 'ride.jpg', mimeType: 'image/jpeg', buffer: await phonePhoto(page) })
}

test('Send a photo: made again on the phone, with no place or camera details, shown, then sent', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const server = await start(page)
  await page.goto('/chat/c2')
  await choosePhoto(page)
  await expect(sheet(page).getByRole('img', { name: 'The photo you chose' })).toBeVisible()
  await expect(sheet(page)).toContainText(
    `${LAURA.display_name} will see this photo in your chat. Where it was taken and the camera details stay on your phone`,
  )
  // Nothing is asked or uploaded until the rider says so.
  expect(server.calls.some((call) => call.fn === 'start_photo')).toBe(false)
  expect(server.files.size).toBe(0)

  await sheet(page).getByRole('button', { name: 'Send photo' }).click()
  await expect(sheet(page)).toHaveAttribute('inert', '')
  const started = server.calls.find((call) => call.fn === 'start_photo')
  expect(started?.body).toEqual({ conversation: 'c2' })
  const sent = server.calls.find((call) => call.fn === 'send_photo')
  // The phone photo is 1600 × 1200 stored sideways: sent the right way up, portrait.
  expect(sent?.body).toMatchObject({ width: 1200, height: 1600 })
  const slotId = String(sent?.body.slot)

  const names = [...server.files.keys()].sort()
  expect(names).toEqual([`${RIDER.id}/${slotId}-preview.webp`, `${RIDER.id}/${slotId}.webp`])
  const photo = server.files.get(`${RIDER.id}/${slotId}.webp`)!
  const preview = server.files.get(`${RIDER.id}/${slotId}-preview.webp`)!
  expectNoMetadata(photo.bytes)
  expectNoMetadata(preview.bytes)
  expect(await inspect(page, photo.bytes, photo.contentType)).toMatchObject({
    width: 1200,
    height: 1600,
    upper: 'red',
    lower: 'blue',
  })
  expect(await inspect(page, preview.bytes, preview.contentType)).toMatchObject({
    width: 360,
    height: 480,
  })

  // The rider's own photo shows at once, from the phone: nothing is downloaded for it.
  await expect(page.locator('.chat-msg--mine .chat-photo img')).toHaveAttribute('src', /^blob:/)
  expect(server.downloads).toEqual([])

  await page.goto('/chat')
  await expect(
    page.getByRole('link', { name: new RegExp(LAURA.display_name ?? '') }),
  ).toContainText('You: Photo')
  expect(errors).toEqual([])
})

test("a friend's photo: its preview in the chat, the photo itself on a tap", async ({ page }) => {
  const errors = collectErrors(page)
  const files = await laurasFiles(page)
  const server = await start(page, {
    messages: {
      c1: [],
      c2: [photoRow({ id: 7, sender_id: LAURA.id, display_name: LAURA.display_name })],
    },
    files,
  })
  await page.goto('/chat/c2')
  const open = page.getByRole('button', { name: 'Open the photo' })
  await expect(open.locator('img')).toHaveAttribute('src', /^blob:/)
  // The chat loads only the preview.
  expect(server.downloads).toEqual([LAURAS_PREVIEW])

  await open.click()
  const title = `Photo from ${LAURA.display_name}`
  await expect(sheet(page).getByRole('heading', { name: title })).toBeVisible()
  await expect(sheet(page).getByRole('img', { name: title })).toBeVisible()
  await expect(sheet(page)).not.toContainText('Loading the photo')
  expect(server.downloads).toEqual([LAURAS_PREVIEW, LAURAS_PHOTO])
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveAttribute('inert', '')

  // A photo's options: nothing to copy; Report.
  await page.locator('.chat-msg__bubble').filter({ has: open }).click({ button: 'right' })
  await expect(sheet(page)).toContainText('Photo')
  await expect(sheet(page).getByRole('button', { name: 'Copy' })).toHaveCount(0)
  await expect(sheet(page).getByRole('button', { name: 'Report' })).toBeVisible()
  expect(errors).toEqual([])
})

test('the rider deletes their own photo', async ({ page }) => {
  const files = await laurasFiles(page)
  await start(page, {
    messages: {
      c1: [],
      c2: [photoRow({ id: 9, sender_id: RIDER.id, display_name: 'Anna Ozola' })],
    },
    files,
  })
  await page.goto('/chat/c2')
  await page
    .locator('.chat-msg__bubble')
    .filter({ has: page.getByRole('button', { name: 'Open the photo' }) })
    .click({ button: 'right' })
  await sheet(page)
    .getByRole('button', { name: text('en', 'chat.actions.delete'), exact: true })
    .click()
  await sheet(page)
    .getByRole('button', { name: text('en', 'chat.actions.deleteConfirm') })
    .click()
  await expect(page.locator('.chat-msg--deleted')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Open the photo' })).toHaveCount(0)
})

test('the 31st photo of the day: the sheet says why, and nothing is uploaded', async ({ page }) => {
  const server = await start(page)
  server.next.start_photo = 'chat.photo_daily_limit'
  await page.goto('/chat/c2')
  await choosePhoto(page)
  await sheet(page).getByRole('button', { name: 'Send photo' }).click()
  await expect(sheet(page)).toContainText(
    "That's 30 photos today, the most there can be. Try again tomorrow.",
  )
  expect(server.files.size).toBe(0)
  expect(server.calls.some((call) => call.fn === 'send_photo')).toBe(false)
})

test('a try that took too long asks again for a new slot', async ({ page }) => {
  const server = await start(page)
  server.next.send_photo = 'chat.photo_slot'
  await page.goto('/chat/c2')
  await choosePhoto(page)
  await sheet(page).getByRole('button', { name: 'Send photo' }).click()
  await expect(sheet(page)).toContainText('That took too long. Send the photo again.')
  await sheet(page).getByRole('button', { name: 'Send photo' }).click()
  await expect(sheet(page)).toHaveAttribute('inert', '')
  expect(server.calls.filter((call) => call.fn === 'start_photo')).toHaveLength(2)
  await expect(page.locator('.chat-msg--mine .chat-photo img')).toBeVisible()
})

test('in a group with its switch on, the sheet says the whole group will see the photo (M9b task 5)', async ({
  page,
}) => {
  const server = await start(page, { groupExtras: true })
  await page.goto('/chat/c1')
  await choosePhoto(page)
  await expect(sheet(page)).toContainText(
    "Everyone in Vidzemes vilki will see this photo in the group's chat.",
  )
  await sheet(page).getByRole('button', { name: 'Send photo' }).click()
  await expect(sheet(page)).toHaveAttribute('inert', '')
  expect(server.calls.find((call) => call.fn === 'start_photo')?.body).toEqual({
    conversation: 'c1',
  })
})

test('no Send a photo in a group chat while its switch is off, as it starts, nor in a direct one', async ({
  page,
}) => {
  const server = await start(page)
  await page.goto('/chat/c1')
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Send a photo' })).toHaveCount(0)
  server.extras = false
  await page.goto('/chat/c2')
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Send a photo' })).toHaveCount(0)
})

for (const lang of LANGUAGE_CODES) {
  test(`chat photos fit a phone (${lang})`, async ({ page }, testInfo) => {
    const files = await laurasFiles(page)
    await start(page, {
      lang,
      messages: {
        c1: [],
        c2: [photoRow({ id: 7, sender_id: LAURA.id, display_name: LAURA.display_name })],
      },
      files,
    })
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`), fullPage: true })
      await expectSosOnScreen(page)
    }

    await page.goto('/chat/c2')
    await expect(page.locator('.chat-photo img')).toHaveAttribute('src', /^blob:/)
    await fits('photos')

    await choosePhoto(page, lang)
    await expect(
      sheet(page).getByRole('img', { name: text(lang, 'chat.photo.chosen') }),
    ).toBeVisible()
    await fits('send-photo')
  })
}
