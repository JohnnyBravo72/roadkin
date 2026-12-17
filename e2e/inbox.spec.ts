import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { collectErrors, expectWordsFit, startInLanguage } from './helpers'
import { inboxRow, mockInboxServer, type InboxRow } from './inboxMock'
import { BRUNO, mockKinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * The inbox behind Home's bell (M6 task 3, RK-212): the count, live; opening an entry reads it;
 * Mark all read; an entry with nothing left to open isn't a link.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

async function start(page: Page, rows: InboxRow[], name = 'Mārtiņš Ozols') {
  const auth = await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: name })
  await mockKinServer(page, {
    requests: [
      { sender: BRUNO.id, recipient: RIDER.id, status: 'pending', sent_at: '2026-12-16T10:00:00Z' },
    ],
  })
  const inbox = await mockInboxServer(page, rows)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, 'en')
  await startSignedIn(page)
  return { inbox, realtime: auth.realtime }
}

const bell = (page: Page) => page.getByRole('link', { name: /^Inbox/ })
const request = () =>
  inboxRow('friend_request', { rider_id: BRUNO.id, display_name: BRUNO.display_name })

test('the bell counts live, and opening an entry reads it', async ({ page }) => {
  const errors = collectErrors(page)
  const { inbox, realtime } = await start(page, [])
  await page.goto('/')
  await expect(bell(page)).toHaveAccessibleName('Inbox')
  await expect.poll(() => realtime.joins.length).toBeGreaterThan(0)

  const entry = request()
  inbox.rows.unshift(entry)
  expect(realtime.inboxChanged(RIDER.id)).toBe(true)
  await expect(bell(page)).toHaveAccessibleName('Inbox, 1 unread')

  await bell(page).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible()
  await page.getByRole('link', { name: /wants to be your friend/ }).click()
  await expect(page).toHaveURL(/\/friends\?tab=requests$/)
  await expect.poll(() => inbox.marked).toEqual([entry.id])

  await page.goto('/')
  await expect(bell(page)).toHaveAccessibleName('Inbox')
  expect(errors).toEqual([])
})

test('Mark all read; a ride the rider was taken off opens nothing', async ({ page }) => {
  const { inbox } = await start(page, [
    inboxRow('ride_removed', { destination_name: 'Sigulda' }),
    request(),
  ])
  await page.goto('/inbox')
  const removed = page.getByText("You're no longer on this ride-out: Sigulda")
  await expect(removed).toBeVisible()
  await expect(page.getByRole('link', { name: /Sigulda/ })).toHaveCount(0)
  await expect(page.getByRole('img', { name: 'Unread' })).toHaveCount(2)

  await page.getByRole('button', { name: 'Mark all read' }).click()
  await expect(page.getByRole('img', { name: 'Unread' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Mark all read' })).toHaveCount(0)
  await expect(removed).toBeVisible()
  expect(inbox.marked).toEqual([null])
})

for (const name of ['Aleksandrs', 'Konstantīns', 'Mārtiņš', 'Jo']) {
  test(`beside the bell, Home greets ${name} without breaking the name`, async ({ page }) => {
    await start(page, [request()], `${name} Ozols`)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Hi, ${name}`)
    await page.evaluate(() => document.fonts.ready)
    await expectWordsFit(page)
  })
}

test('an empty inbox says what will show up there', async ({ page }) => {
  await start(page, [])
  await page.goto('/inbox')
  await expect(page.getByText(/^Nothing new\./)).toBeVisible()
})
