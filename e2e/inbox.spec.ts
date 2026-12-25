import { expect, test, type Page } from '@playwright/test'
import { FAKE_SUPABASE_URL, INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { collectErrors, expectWordsFit, startInLanguage, toastRegion } from './helpers'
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

test("a review of the rider's check-ins opens the quest; a rejected one says why (M10 task 5)", async ({
  page,
}) => {
  const quest = '00000000-0000-4000-8000-0000000000f1'
  await start(page, [
    inboxRow('checkin_rejected', {
      destination_name: 'Liepāja',
      quest_id: quest,
      note: "The photo isn't at the harbour.",
    }),
    inboxRow('checkin_approved', { destination_name: 'Rīga', quest_id: quest }),
  ])
  await page.goto('/inbox')
  const rejected = page.getByRole('link', { name: /Your check-ins at Liepāja weren't counted/ })
  await expect(rejected).toContainText("The photo isn't at the harbour.")
  await expect(
    page.getByRole('link', { name: /Your check-ins at Rīga were approved/ }),
  ).toBeVisible()
  await rejected.click()
  await expect(page).toHaveURL(new RegExp(`/quests/${quest}$`))
})

test("a report's outcome says what was decided, and the reporter may ask once for another look", async ({
  page,
}) => {
  const errors = collectErrors(page)
  const dismissed = inboxRow('report_dismissed')
  await start(page, [dismissed, inboxRow('report_actioned')])
  const asked: Record<string, unknown>[] = []
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
  }
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/ask_report_review`, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    asked.push(route.request().postDataJSON() as Record<string, unknown>)
    return route.fulfill({
      status: 200,
      headers: cors,
      contentType: 'application/json',
      body: JSON.stringify(asked.length === 1 ? 'sent' : 'already'),
    })
  })
  await page.goto('/inbox')
  await expect(page.getByText('We looked at your report and took no action')).toBeVisible()
  await expect(
    page.getByText('We looked at your report and took action', { exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: /your report/ })).toHaveCount(0)

  const disagree = page.getByRole('button', { name: 'Disagree? Ask for another look' })
  await expect(disagree).toHaveCount(2)
  await disagree.first().click()
  const sheet = page.getByRole('dialog', { name: 'Ask for another look' })
  await expect(sheet).toContainText(
    'A moderator looks at your report again. You can ask once for each report.',
  )
  await sheet.getByLabel('Why do you disagree? (optional)').fill('They kept on in messages')
  await sheet.getByRole('button', { name: 'Send' }).click()
  await expect(toastRegion(page)).toContainText('Sent. A moderator will look again.')
  expect(asked).toEqual([{ notification: dismissed.id, note: 'They kept on in messages' }])

  await disagree.first().click()
  await sheet.getByRole('button', { name: 'Send' }).click()
  await expect(sheet.getByRole('alert')).toHaveText(
    "You've already asked for another look at this report.",
  )
  expect(errors).toEqual([])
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
