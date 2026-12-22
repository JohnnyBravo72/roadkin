import { expect, test, type Page } from '@playwright/test'
import {
  chatRow,
  messageRow,
  mockChatServer,
  type ChatRow,
  type MessageRow,
  type RemovalRow,
} from './chatMock'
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
  tabBar,
  text,
  toastRegion,
} from './helpers'
import { kinRow, LAURA, mockKinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * Group chat in the app (M7 task 12, RK-205; D54): Home › Chat with what is unread, one chat with
 * its messages and the message field where the tab bar would be, live updates, a message's
 * options (Copy, Delete, Report), Mute, the group page's Chat, and a message a moderator removed
 * (part 3): why, for its writer, and a review. Who reads what, the limits and blocks are the
 * database's rules (supabase/tests/group_chat.test.sql, message_removals.test.sql).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const sheet = (page: Page) => page.getByRole('dialog')
const OSKARS = '00000000-0000-4000-8000-0000000000c1'

const GROUP = groupRow({
  id: 'g1',
  name: 'Vidzemes vilki',
  region: 'vidzeme',
  members: 8,
  join_mode: 'invite',
  my_status: 'member',
  my_role: 'member',
})

const CHAT = (extra: Partial<ChatRow> = {}) =>
  chatRow({ id: 'c1', title: 'Vidzemes vilki', group_id: 'g1', unread: 2, ...extra })

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

const MESSAGES: MessageRow[] = [
  messageRow({
    id: 1,
    sender_id: OSKARS,
    display_name: 'Oskars Liepa',
    body: 'Rīt 9:00 pie Ulbrokas?',
    created_at: minutesAgo(30),
  }),
  messageRow({
    id: 2,
    sender_id: RIDER.id,
    display_name: 'Anna Ozola',
    body: 'Būšu!',
    created_at: minutesAgo(20),
  }),
  messageRow({
    id: 3,
    sender_id: OSKARS,
    display_name: 'Oskars Liepa',
    body: 'Super, tad tiekamies.',
    created_at: minutesAgo(10),
  }),
]

/** One of the rider's own messages and one of Oskars's, both removed by a moderator. */
const REMOVED: MessageRow[] = [
  messageRow({
    id: 4,
    sender_id: RIDER.id,
    display_name: 'Anna Ozola',
    body: null,
    deleted_by: 'moderator',
    created_at: minutesAgo(8),
  }),
  messageRow({
    id: 5,
    sender_id: OSKARS,
    display_name: 'Oskars Liepa',
    body: null,
    deleted_by: 'moderator',
    created_at: minutesAgo(6),
  }),
]

const REMOVAL: RemovalRow = {
  id: 'z1',
  conversation: 'c1',
  message_id: 4,
  reason: 'Insults another rider',
  created_at: minutesAgo(5),
  review_asked_at: null,
  review_answer: null,
}

async function start(
  page: Page,
  {
    lang = 'en',
    chats = [CHAT()],
    messages = { c1: MESSAGES } as Record<string, MessageRow[]>,
    removals = [] as RemovalRow[],
    canMessage = [] as string[],
  } = {},
) {
  const auth = await mockSupabaseAuth(page)
  const profile = await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockKinServer(page, { kin: [kinRow(LAURA)] })
  await mockGroupsServer(page, { groups: [GROUP] })
  const server = await mockChatServer(page, { chats, messages, removals, canMessage })
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return { server, profile, realtime: auth.realtime }
}

const bubble = (page: Page, body: string) =>
  page.locator('.chat-msg__bubble').filter({ hasText: body })

test('Home › Chat lists the group chat with what is unread', async ({ page }) => {
  const errors = collectErrors(page)
  await start(page)
  await page.goto('/')
  const row = page.getByRole('link', { name: /^Chat/ })
  await expect(row).toContainText('2')
  await row.click()

  await expect(page).toHaveURL(/\/chat$/)
  await expect(page.getByRole('heading', { name: 'Chat', level: 1 })).toBeVisible()
  const chat = page.getByRole('link', { name: /Vidzemes vilki/ })
  await expect(chat).toContainText('Oskars Liepa: Super, tad tiekamies.')
  await expect(chat.getByRole('img', { name: '2 unread' })).toBeVisible()
  expect(errors).toEqual([])
})

test('a chat shows its messages, marks them read and sends one', async ({ page }) => {
  const { server } = await start(page)
  await page.goto('/chat/c1')

  await expect(page.getByRole('heading', { name: 'Vidzemes vilki', level: 1 })).toBeVisible()
  await expect(bubble(page, 'Rīt 9:00 pie Ulbrokas?')).toBeVisible()
  // Others' messages on the left with the name on the first of a run; the rider's own on the right.
  await expect(page.locator('.chat-msg--theirs .chat-msg__name').first()).toHaveText('Oskars Liepa')
  await expect(page.locator('.chat-msg--mine')).toContainText('Būšu!')
  await expect(page.getByText('Today', { exact: true })).toBeVisible()
  await expect.poll(() => server.calls.some((call) => call.fn === 'mark_read')).toBe(true)

  // The tab bar gives way to the message field; the SOS pill stays.
  await expect(tabBar(page)).not.toBeInViewport()
  await expectSosOnScreen(page)

  const field = page.getByRole('textbox', { name: 'Message' })
  const send = page.getByRole('button', { name: 'Send', exact: true })
  await expect(send).toBeDisabled()
  await field.fill('  Es paņemšu kafiju.\nLīdz rītam!  ')
  await send.click()
  await expect(bubble(page, 'Es paņemšu kafiju.')).toBeVisible()
  await expect(field).toHaveValue('')
  expect(server.calls.find((call) => call.fn === 'send_message')?.body).toEqual({
    conversation: 'c1',
    body: '  Es paņemšu kafiju.\nLīdz rītam!  ',
  })
})

test('a new message arrives live', async ({ page }) => {
  const { server, realtime } = await start(page)
  await page.goto('/chat/c1')
  await expect(bubble(page, 'Super, tad tiekamies.')).toBeVisible()

  server.messages.c1.push(
    messageRow({ id: 4, sender_id: OSKARS, display_name: 'Oskars Liepa', body: 'Un benzīns?' }),
  )
  expect(realtime.chatChanged(RIDER.id)).toBe(true)
  await expect(bubble(page, 'Un benzīns?')).toBeVisible()
})

test('a refused message says why and keeps the text', async ({ page }) => {
  const { server } = await start(page)
  await page.goto('/chat/c1')
  server.next.send_message = 'chat.too_fast'
  const field = page.getByRole('textbox', { name: 'Message' })
  await field.fill('Vēl viena')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText("That's 10 messages in a minute. Wait a moment.")
  await expect(field).toHaveValue('Vēl viena')
})

test("another's message: Copy and Report, which says what moderators see", async ({ page }) => {
  const { server } = await start(page)
  await page.goto('/chat/c1')
  // A long press, or here the context menu, opens the options.
  await bubble(page, 'Super, tad tiekamies.').click({ button: 'right' })
  await expect(sheet(page).getByRole('button', { name: 'Copy' })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: 'Delete' })).toHaveCount(0)
  await sheet(page).getByRole('button', { name: 'Report' }).click()

  await expect(sheet(page).getByRole('heading', { name: 'Report this message' })).toBeVisible()
  await expect(sheet(page)).toContainText("We'll see this message and the five before it.")
  await sheet(page).getByRole('radio', { name: 'Harassment or threats' }).click()
  await sheet(page).getByRole('button', { name: 'Send report' }).click()
  await expect(toastRegion(page)).toContainText('Thanks. A moderator will look at it.')
  expect(server.calls.find((call) => call.fn === 'report_message')?.body).toMatchObject({
    message: 3,
    reason: 'harassment',
  })
})

test('the rider deletes their own message, with a second tap', async ({ page }) => {
  const { server } = await start(page)
  await page.goto('/chat/c1')
  // For keyboards and screen readers: the options button.
  await page.locator('.chat-msg--mine').getByRole('button', { name: 'Message options' }).focus()
  await page.keyboard.press('Enter')
  await expect(sheet(page).getByRole('button', { name: 'Report' })).toHaveCount(0)
  await sheet(page).getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(sheet(page)).toContainText(
    'Everyone in the chat will see “Message deleted” instead.',
  )
  await sheet(page).getByRole('button', { name: 'Delete for everyone' }).click()

  await expect(toastRegion(page)).toContainText('Message deleted.')
  await expect(page.locator('.chat-msg--mine')).toContainText('Message deleted')
  expect(server.calls.find((call) => call.fn === 'delete_message')?.body).toEqual({ message: 2 })
})

test("a group's admin may delete anyone's message", async ({ page }) => {
  await start(page, { chats: [CHAT({ my_role: 'admin' })] })
  await page.goto('/chat/c1')
  await bubble(page, 'Super, tad tiekamies.').click({ button: 'right' })
  await expect(sheet(page).getByRole('button', { name: 'Delete', exact: true })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: 'Report' })).toBeVisible()
})

test('Mute, and Unmute again', async ({ page }) => {
  const { server } = await start(page)
  await page.goto('/chat/c1')
  await page.getByRole('button', { name: 'Mute', exact: true }).click()
  await expect(toastRegion(page)).toContainText("Muted. You won't be notified about this chat.")
  await expect(page.getByRole('button', { name: 'Unmute' })).toHaveAttribute('aria-pressed', 'true')
  expect(server.calls.find((call) => call.fn === 'mute_conversation')?.body).toEqual({
    conversation: 'c1',
    muted: true,
  })
})

test("an empty chat says hello; one that can't be read can't be opened", async ({ page }) => {
  await start(page, { messages: { c1: [] } })
  await page.goto('/chat/c1')
  await expect(
    page.getByText('Say hello. Keep it friendly: riders you report are looked at by RoadKin.'),
  ).toBeVisible()

  await page.goto('/chat/c9')
  await expect(page.getByRole('heading', { name: "This chat can't be opened" })).toBeVisible()
  await page.getByRole('link', { name: 'Back to Chat' }).click()
  await expect(page).toHaveURL(/\/chat$/)
})

test('50 messages at a time: Earlier messages loads the ones before', async ({ page }) => {
  const many = Array.from({ length: 60 }, (_, i) =>
    messageRow({
      id: i + 1,
      sender_id: OSKARS,
      display_name: 'Oskars Liepa',
      body: `Ziņa ${i + 1}`,
      created_at: minutesAgo(120 - i),
    }),
  )
  const { server } = await start(page, { messages: { c1: many } })
  await page.goto('/chat/c1')
  await expect(bubble(page, 'Ziņa 60')).toBeInViewport()
  await expect(bubble(page, 'Ziņa 11')).toHaveCount(1)
  await expect(page.locator('.chat-msg__body').filter({ hasText: /^Ziņa 10$/ })).toHaveCount(0)

  await page.getByRole('button', { name: 'Earlier messages' }).click()
  await expect(page.locator('.chat-msg__body').filter({ hasText: /^Ziņa 1$/ })).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Earlier messages' })).toHaveCount(0)
  expect(server.calls.filter((call) => call.fn === 'conversation_messages').at(-1)?.body).toEqual({
    conversation: 'c1',
    before: 11,
    page: 50,
  })
})

test('a message a moderator removed says so; its writer reads why and asks once for a review', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const { server } = await start(page, {
    messages: { c1: [...MESSAGES, ...REMOVED] },
    removals: [REMOVAL],
  })
  await page.goto('/chat/c1')
  await expect(page.getByText('Removed by a moderator')).toHaveCount(2)
  // Only the writer may ask why: Oskars's removed message has no button.
  const why = page.getByRole('button', { name: 'Why?' })
  await expect(why).toHaveCount(1)
  await why.click()

  const dialog = sheet(page)
  await expect(
    dialog.getByRole('heading', { name: 'A moderator removed your message' }),
  ).toBeVisible()
  await expect(dialog).toContainText('Why: Insults another rider')
  await dialog
    .getByLabel('Why it should be put back (optional)')
    .fill('It was a joke between friends')
  await dialog.getByRole('button', { name: 'Ask for a review' }).click()
  await expect(toastRegion(page)).toContainText('Sent. A moderator will look again.')
  expect(
    server.calls
      .filter((call) => call.fn === 'ask_message_removal_review')
      .map((call) => call.body),
  ).toEqual([{ removal: 'z1', note: 'It was a joke between friends' }])

  await why.click()
  await expect(sheet(page)).toContainText('You asked for a review.')
  await expect(sheet(page).getByRole('button', { name: 'Ask for a review' })).toHaveCount(0)
  expect(errors).toEqual([])
})

test("a moderator's notice, which names the group, opens its chat", async ({ page }) => {
  await start(page)
  await page.goto('/groups/g1/chat')
  await expect(page).toHaveURL(/\/chat\/c1$/)
  await page.goto('/groups/gone/chat')
  await expect(page).toHaveURL(/\/chat$/)
})

/** A friend chat with Laura (task 13). */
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

test("Message on a friend's screen opens the chat with them, which names them", async ({
  page,
}) => {
  const errors = collectErrors(page)
  const { server } = await start(page, {
    chats: [CHAT(), FRIEND_CHAT()],
    messages: { c1: MESSAGES, c2: [] },
    canMessage: [LAURA.id],
  })
  await page.goto(`/friends/${LAURA.id}`)
  await page.getByRole('button', { name: 'Message', exact: true }).click()
  await expect(page).toHaveURL(/\/chat\/c2$/)
  expect(
    server.calls.filter((call) => call.fn === 'open_direct_chat').map((call) => call.body),
  ).toEqual([{ rider: LAURA.id }])
  const title = page.getByRole('link', {
    name: new RegExp(`${LAURA.display_name}. Open their screen`),
  })
  await expect(title).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeVisible()
  await title.click()
  await expect(page).toHaveURL(new RegExp(`/friends/${LAURA.id}$`))
  expect(errors).toEqual([])
})

test('no Message for a friend the database says the rider may not write to', async ({ page }) => {
  await start(page)
  await page.goto(`/friends/${LAURA.id}`)
  await expect(page.getByRole('button', { name: 'Remove friend' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Message', exact: true })).toHaveCount(0)
})

test('a friend chat with Direct messages off on either side stays readable, closed for writing', async ({
  page,
}) => {
  await start(page, {
    chats: [FRIEND_CHAT({ can_write: false })],
    messages: {
      c2: [
        messageRow({ id: 9, sender_id: LAURA.id, display_name: LAURA.display_name, body: 'Rīt?' }),
      ],
    },
  })
  await page.goto('/chat/c2')
  await expect(bubble(page, 'Rīt?')).toBeVisible()
  await expect(page.getByText("You can't write here right now")).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Message' })).toHaveCount(0)
})

test('Settings › Privacy › Direct messages: off, and nobody can write', async ({ page }) => {
  const { profile } = await start(page)
  await page.goto('/settings/privacy')
  const toggle = page.getByRole('switch', { name: 'Direct messages' })
  await expect(toggle).toBeChecked()
  await expect(page.getByText('Only your friends can write to you. Off: nobody can.')).toBeVisible()
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await expect.poll(() => profile.saves).toEqual([{ direct_messages: false }])
})

test("the group's page opens its chat", async ({ page }) => {
  await start(page)
  await page.goto('/groups/g1')
  const chat = page.getByRole('link', { name: /^Chat/ })
  await expect(chat.getByRole('img', { name: '2 unread' })).toBeVisible()
  await chat.click()
  await expect(page).toHaveURL(/\/chat\/c1$/)
})

for (const lang of LANGUAGE_CODES) {
  test(`chat fits a phone (${lang})`, async ({ page }, testInfo) => {
    await start(page, {
      lang,
      messages: { c1: [...MESSAGES, ...REMOVED] },
      removals: [REMOVAL],
    })
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`), fullPage: true })
      await expectSosOnScreen(page)
    }

    await page.goto('/chat')
    await expect(page.getByRole('link', { name: /Vidzemes vilki/ })).toBeVisible()
    await fits('list')

    await page.goto('/chat/c1')
    await expect(bubble(page, 'Super, tad tiekamies.')).toBeVisible()
    await fits('chat')
    await bubble(page, 'Super, tad tiekamies.').click({ button: 'right' })
    await expect(sheet(page)).toBeVisible()
    await fits('options')
    await sheet(page)
      .getByRole('button', { name: text(lang, 'chat.actions.report') })
      .click()
    await expect(sheet(page).getByText(text(lang, 'chat.reportAbout'))).toBeVisible()
    await fits('report')

    await page.goto('/chat/c1')
    await page.getByRole('button', { name: text(lang, 'chat.removal.open') }).click()
    await expect(sheet(page).getByText(text(lang, 'chat.removal.askIntro'))).toBeVisible()
    await fits('removal')

    await page.goto('/settings/privacy')
    await expect(
      page.getByRole('switch', { name: text(lang, 'settings.privacy.directMessages') }),
    ).toBeVisible()
    await fits('privacy')
  })
}
