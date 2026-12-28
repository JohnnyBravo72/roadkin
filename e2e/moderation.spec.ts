import { expect, test, type Page } from '@playwright/test'
import { mockAdminServer, RIGHT_CODE } from './adminMock'
import { FAKE_SUPABASE_URL, INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectSosOnScreen,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
  toastRegion,
} from './helpers'
import { LAURA, mockKinServer } from './kinMock'
import {
  mockModerationServer,
  type MySuspensionRow,
  type QueueRow,
  type RemovalRow,
  type ResetRow,
  type SuspensionRow,
} from './moderationMock'
import { storedPhoto } from './phonePhoto'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Moderation (M7 task 5, RK-108, RK-225): the queue and the suspended accounts in /admin, and the
 * card a suspended rider sees on Home. Who may moderate, and that nobody sees their own case or
 * who reported, is the database's rule (supabase/tests/moderation_queue.test.sql).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function start(page: Page, lang = 'en') {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockKinServer(page, {})
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
}

async function enterCode(page: Page) {
  await page.goto('/admin')
  await page.getByLabel('Six-digit code').fill(RIGHT_CODE)
  await page.getByRole('button', { name: 'Continue' }).click()
}

const PROFILE_REPORT: QueueRow = {
  id: 'r1',
  created_at: '2026-12-18T08:00:00Z',
  context: 'profile',
  context_id: null,
  reason: 'harassment',
  note: 'Threatened me after the ride',
  evidence: { display_name: 'Kaspars', handle: 'kaspars' },
  rider_id: 'b1',
  display_name: 'Kaspars B.',
  handle: 'kaspars.b',
  open_reports: 2,
  handled_reports: 0,
  suspensions: 0,
  suspended: false,
  suspended_until: null,
}

const RIDE_REPORT: QueueRow = {
  id: 'r2',
  created_at: '2026-12-18T09:30:00Z',
  context: 'ride_out',
  context_id: 'ride-1',
  reason: 'spam',
  note: null,
  evidence: {
    destination_name: 'Sigulda',
    note: 'Cheap tyres at my shop!',
    departs_at: '2026-12-20T09:00:00Z',
  },
  rider_id: 'b2',
  display_name: 'Ivars',
  handle: null,
  open_reports: 1,
  handled_reports: 1,
  suspensions: 1,
  suspended: true,
  suspended_until: null,
}

const WAITING_REVIEW: SuspensionRow = {
  id: 's1',
  rider_id: 'b3',
  display_name: 'Dace',
  handle: 'dace',
  from_at: '2026-12-17T12:00:00Z',
  until: '2026-12-24T12:00:00Z',
  reason: 'Spam in ride-outs',
  mine: true,
  review_asked_at: '2026-12-18T07:00:00Z',
  review_note: 'It was a club ride, not an ad',
  review_answer: null,
}

// A week from now at midday, so the card shows it whatever day the tests run.
const SUSPENDED_UNTIL = new Date(
  Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + 7, 12),
)

const SUSPENDED: MySuspensionRow = {
  reason: 'Threats to another rider',
  until: SUSPENDED_UNTIL.toISOString(),
  from_at: new Date(SUSPENDED_UNTIL.getTime() - 14 * 86_400_000).toISOString(),
  review_asked_at: null,
  review_answer: null,
}

const GROUP_REPORT: QueueRow = {
  id: 'r3',
  created_at: '2026-12-18T11:00:00Z',
  context: 'group',
  context_id: 'g1',
  reason: 'harassment',
  note: 'The name insults a town',
  evidence: { group_name: 'Ogres idioti', group_description: 'Mēs braucam', group_part: 'name' },
  rider_id: 'b4',
  display_name: 'Oskars',
  handle: null,
  open_reports: 1,
  handled_reports: 0,
  suspensions: 0,
  suspended: false,
  suspended_until: null,
}

const GROUP_RESET: ResetRow = {
  id: 'z1',
  group_id: 'g2',
  group_name: '#3FA2C1',
  part: 'name',
  before: 'Melnie vilki',
  reason: 'Insults in the name',
  created_at: '2026-12-18T12:00:00Z',
  review_asked_at: '2026-12-18T13:00:00Z',
  review_note: 'It is a band name',
  mine: false,
}

const MESSAGE_REPORT: QueueRow = {
  id: 'r4',
  created_at: '2026-12-21T10:00:00Z',
  context: 'message',
  context_id: 'c1',
  reason: 'harassment',
  note: 'Rude to a new member',
  evidence: {
    message_id: 12,
    group_name: 'Vidzemes vilki',
    messages: [
      { id: 11, sender: 'Oskars Liepa', body: 'Welcome, Rita!', at: '2026-12-21T09:50:00Z' },
      { id: 12, sender: 'Kaspars B.', body: 'Nobody asked you here', at: '2026-12-21T09:55:00Z' },
    ],
  },
  rider_id: 'b5',
  display_name: 'Kaspars B.',
  handle: 'kaspars.b',
  open_reports: 1,
  handled_reports: 0,
  suspensions: 0,
  suspended: false,
  suspended_until: null,
}

const MESSAGE_REMOVAL: RemovalRow = {
  id: 'x1',
  group_name: 'Kurzemes kaijas',
  rider_id: 'b6',
  display_name: 'Ivars',
  handle: null,
  body: 'You ride like my grandmother',
  reason: 'Insults another rider',
  created_at: '2026-12-20T18:00:00Z',
  review_asked_at: '2026-12-21T08:00:00Z',
  review_note: 'We are old friends, it was a joke',
  mine: false,
}

test('a message report shows it with the ones before; the moderator deletes it with a reason, and answers a review', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page)
  await mockAdminServer(page, 'moderator', { verified: true })
  const server = await mockModerationServer(page, {
    reports: [MESSAGE_REPORT],
    removals: [MESSAGE_REMOVAL],
  })
  await enterCode(page)

  const card = page.getByRole('listitem').filter({ hasText: 'Nobody asked you here' }).first()
  await expect(card).toContainText('Group chat: Vidzemes vilki')
  await expect(card).toContainText('Welcome, Rita!')
  await expect(card.locator('.is-reported')).toContainText('Reported')
  await card.getByRole('button', { name: 'Delete message…' }).click()
  const sheet = page.getByRole('dialog', { name: 'Delete the reported message' })
  await expect(sheet).toContainText('Its text goes for everyone in the chat')
  await sheet.getByLabel("Why (shown to the message's writer)").fill('Insults a new member')
  await sheet.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(toastRegion(page)).toContainText('Deleted. The writer is told.')
  expect(
    server.calls.filter((call) => call.fn === 'delete_reported_message').map((call) => call.body),
  ).toEqual([{ report: 'r4', reason: 'Insults a new member' }])

  const review = page.getByRole('region', { name: 'Deleted messages to review' })
  await expect(review).toContainText('You ride like my grandmother')
  await expect(review).toContainText('We are old friends, it was a joke')
  await review.getByRole('button', { name: 'Put it back' }).click()
  await expect(toastRegion(page)).toContainText('Put back. The writer is told.')
  await expect(review).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a reported photo opens only when the moderator asks, and a removed one can be put back (M9b)', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const photo = 'b5/00000000-0000-4000-8000-0000000000f1.jpg'
  const files: [string, { bytes: Buffer; contentType: string }][] = [
    [photo, { bytes: await storedPhoto(page, 1200, 900), contentType: 'image/jpeg' }],
  ]
  await start(page)
  await mockAdminServer(page, 'moderator', { verified: true })
  const report: QueueRow = {
    ...MESSAGE_REPORT,
    id: 'r5',
    evidence: {
      message_id: 21,
      messages: [
        { id: 20, sender: 'Kaspars B.', body: null, kind: 'pin', at: '2026-12-24T09:50:00Z' },
        { id: 21, sender: 'Kaspars B.', body: null, kind: 'photo', at: '2026-12-24T09:55:00Z' },
      ],
    },
  }
  const server = await mockModerationServer(page, {
    reports: [report],
    removals: [{ ...MESSAGE_REMOVAL, body: null, kind: 'photo', report_id: 'r6' }],
    photos: { r5: photo, r6: photo },
    files,
  })
  await enterCode(page)

  const card = page.getByRole('listitem').filter({ hasText: 'Rude to a new member' }).first()
  // A pin's place is never in a report: only that one was shared.
  await expect(card).toContainText('A location was shared (the report keeps only that)')
  await expect(card).toContainText(
    'Opening it is written to the audit log. The link to it lasts a minute.',
  )
  // Nothing of the photo is asked for until the moderator opens it.
  await expect(card.getByRole('img', { name: 'The reported photo' })).toHaveCount(0)
  expect(server.opened).toEqual([])
  expect(server.downloads).toEqual([])

  await card.getByRole('button', { name: 'Open the photo' }).click()
  await expect(card.getByRole('img', { name: 'The reported photo' })).toHaveAttribute(
    'src',
    /^blob:/,
  )
  expect(server.opened).toEqual(['r5'])
  expect(server.downloads).toEqual([photo])
  await card.getByRole('button', { name: 'Close the photo' }).click()
  await expect(card.getByRole('img', { name: 'The reported photo' })).toHaveCount(0)

  const review = page.getByRole('region', { name: 'Deleted messages to review' })
  await expect(review).toContainText('A photo')
  await review.getByRole('button', { name: 'Open the photo' }).click()
  await expect(review.getByRole('img', { name: 'The reported photo' })).toBeVisible()
  expect(server.opened).toEqual(['r5', 'r6'])
  await review.getByRole('button', { name: 'Put it back' }).click()
  await expect(toastRegion(page)).toContainText('Put back. The writer is told.')
  expect(errors).toEqual([])
})

test('flagged check-ins: the moderator sees them, opens a photo, approves one quest and rejects another (M10)', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const photo = 'b7/00000000-0000-4000-8000-00000000c0a1.webp'
  const files: [string, { bytes: Buffer; contentType: string }][] = [
    [photo, { bytes: await storedPhoto(page, 1200, 900), contentType: 'image/jpeg' }],
  ]
  await start(page)
  await mockAdminServer(page, 'moderator', { verified: true })
  const checkin = (extra: Record<string, unknown>) => ({
    id: '00000000-0000-4000-8000-00000000c0a1',
    position: 2,
    name: { en: 'Liepāja harbour', lv: 'Liepājas osta' },
    at: '2026-12-24T10:12:00Z',
    distance_m: 12,
    accuracy_m: 8,
    status: 'flagged',
    flags: ['travel'],
    has_photo: true,
    previous_km: 192.3,
    previous_minutes: 4,
    ...extra,
  })
  const review = (run: string, name: string, extra: Record<string, unknown>) => ({
    run_id: run,
    quest_id: 'q1',
    quest_title: { en: 'West coast', lv: 'Rietumu krasts' },
    quest_points: 200,
    rider_id: 'b7',
    display_name: name,
    handle: null,
    started_at: '2026-12-24T09:00:00Z',
    checkins: [checkin(extra)],
  })
  const server = await mockModerationServer(page, {
    checkinReviews: [
      review('run-a', 'Ance', {}),
      review('run-b', 'Bruno', {
        id: '00000000-0000-4000-8000-00000000c0b2',
        has_photo: false,
        previous_km: null,
        previous_minutes: null,
      }),
    ],
    checkinPhotos: { '00000000-0000-4000-8000-00000000c0a1': photo },
    files,
  })
  await enterCode(page)

  const section = page.getByRole('region', { name: 'Check-ins to review' })
  const ance = section.getByRole('listitem').filter({ hasText: 'Ance' }).first()
  await expect(ance).toContainText('West coast · 200 points')
  await expect(ance).toContainText('12 m from the stop, accurate to 8 m')
  await expect(ance).toContainText(
    "Travel: 192.3 km from the rider's previous check-in, 4 min before",
  )
  // Never a speed.
  await expect(section).not.toContainText('km/h')
  // The photo opens only on a tap, through its 60-second link.
  expect(server.opened).toEqual([])
  await ance.getByRole('button', { name: 'Open the photo' }).click()
  await expect(ance.getByRole('img', { name: 'The reported photo' })).toHaveAttribute(
    'src',
    /^blob:/,
  )
  expect(server.opened).toEqual(['00000000-0000-4000-8000-00000000c0a1'])

  await ance.getByRole('button', { name: 'Approve', exact: true }).click()
  await ance.getByRole('button', { name: 'Approve: it pays its points' }).click()
  await expect(toastRegion(page)).toContainText('Approved. The quest pays its points.')
  expect(server.calls.find((call) => call.fn === 'answer_checkin_review')?.body).toMatchObject({
    run: 'run-a',
    approve: true,
  })

  const bruno = section.getByRole('listitem').filter({ hasText: 'Bruno' }).first()
  await expect(bruno).toContainText("Travel: unlikely after the rider's previous check-in")
  await bruno.getByRole('button', { name: 'Reject…' }).click()
  await expect(bruno.getByRole('button', { name: 'Reject', exact: true })).toBeDisabled()
  await bruno.getByLabel('Why (the rider sees this)').fill('The photo is from the gallery')
  await bruno.getByRole('button', { name: 'Reject', exact: true }).click()
  await expect(toastRegion(page)).toContainText('Rejected. The rider sees why.')
  expect(server.calls.filter((call) => call.fn === 'answer_checkin_review').at(-1)?.body).toEqual({
    run: 'run-b',
    approve: false,
    reason: 'The photo is from the gallery',
  })
  await expect(section).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a moderator is told when nobody else can review their own quest', async ({ page }) => {
  await start(page)
  await mockAdminServer(page, 'admin', { verified: true })
  await mockModerationServer(page, {
    stuck: [{ run_id: 'run-1', quest_title: { en: 'West coast', lv: 'Rietumu krasts' } }],
  })
  await enterCode(page)
  const stuck = page.getByRole('region', { name: 'Your quest is stuck in review' })
  await expect(stuck).toContainText(
    'Waiting for review: West coast. Nobody reviews their own quest',
  )
  await expectNoHorizontalOverflow(page)
})

test('a group report names the part; the moderator resets it with a reason, and answers a review', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page)
  await mockAdminServer(page, 'moderator', { verified: true })
  const server = await mockModerationServer(page, {
    reports: [GROUP_REPORT],
    resets: [GROUP_RESET],
  })
  await enterCode(page)

  const card = page.getByRole('listitem').filter({ hasText: 'Ogres idioti' })
  await expect(card).toContainText('Reported: Name')
  await card.getByRole('button', { name: 'Reset part…' }).click()
  const sheet = page.getByRole('dialog', { name: 'Reset part of the group' })
  await expect(sheet.getByRole('radio', { name: 'Name' })).toHaveAttribute('aria-checked', 'true')
  await expect(sheet.getByRole('radio', { name: 'Photo' })).toHaveCount(0)
  await expect(sheet).toContainText('The name becomes neutral')
  await sheet.getByLabel("Why (shown to the group's owner)").fill('Insults a town')
  await sheet.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(toastRegion(page)).toContainText('Reset. The owner is told.')
  expect(
    server.calls.filter((call) => call.fn === 'reset_group_detail').map((call) => call.body),
  ).toEqual([{ report: 'r3', part: 'name', reason: 'Insults a town' }])

  const review = page.getByRole('region', { name: 'Group changes to review' })
  await expect(review).toContainText('Before: Melnie vilki')
  await expect(review).toContainText('It is a band name')
  await review.getByRole('button', { name: 'Put it back' }).click()
  await expect(toastRegion(page)).toContainText('Put back. The owner is told.')
  await expect(review).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a moderator suspends a rider for a week with a reason, and dismisses a report in two taps', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page)
  await mockAdminServer(page, 'moderator', { verified: true })
  const server = await mockModerationServer(page, { reports: [PROFILE_REPORT, RIDE_REPORT] })
  await enterCode(page)

  await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible()
  const first = page.getByRole('listitem').filter({ hasText: 'Kaspars B.' })
  await expect(first).toContainText('Harassment or threats · Profile')
  await expect(first).toContainText('@kaspars.b')
  await expect(first).toContainText('Name when reported: Kaspars @kaspars')
  await expect(first).toContainText('Threatened me after the ride')
  await expect(first).toContainText('2 open reports · 0 earlier reports · 0 suspensions so far')
  const second = page.getByRole('listitem').filter({ hasText: 'Ivars' })
  await expect(second).toContainText('Ride-out: Sigulda')
  await expect(second).toContainText('Ride-out note: Cheap tyres at my shop!')
  await expect(second).toContainText('No note.')
  await expect(second).toContainText('Account suspended with no end date')
  // Who reported is never shown: the database doesn't say.
  await expect(page.getByRole('heading', { name: 'Suspended accounts' })).toBeVisible()
  await expect(page.getByText('No account is suspended.')).toBeVisible()

  await first.getByRole('button', { name: 'Suspend…' }).click()
  const sheet = page.locator('.sheet')
  await expect(sheet.getByRole('heading', { name: 'Suspend Kaspars B.' })).toBeVisible()
  const send = button(page, 'Suspend')
  await expect(send).toBeDisabled()
  await sheet.getByRole('radio', { name: '7 days' }).click()
  await expect(send).toBeDisabled()
  await sheet.getByLabel('Reason, shown in their account').fill('  Threats to another rider  ')
  await send.click()
  await expect(toastRegion(page)).toContainText('Account suspended.')
  expect(server.calls.filter((c) => c.fn === 'moderate').map((c) => c.body)).toEqual([
    { report: 'r1', action: 'suspend', reason: 'Threats to another rider', days: 7 },
  ])
  await expect(page.getByRole('listitem').filter({ hasText: 'Kaspars B.' })).toContainText(
    'Your decision',
  )

  await second.getByRole('button', { name: 'Dismiss' }).click()
  expect(server.calls.filter((c) => c.fn === 'moderate')).toHaveLength(1)
  await second.getByRole('button', { name: 'Tap again to dismiss' }).click()
  await expect(toastRegion(page)).toContainText('Report dismissed')
  expect(server.calls.filter((c) => c.fn === 'moderate').at(-1)?.body).toEqual({
    report: 'r2',
    action: 'dismiss',
  })
  await expect(page.getByText('No reports waiting.')).toBeVisible()
  expect(errors).toEqual([])
})

test('a review waits first; the moderator who decided is asked to leave it to someone else', async ({
  page,
}) => {
  await start(page)
  await mockAdminServer(page, 'moderator', { verified: true })
  const server = await mockModerationServer(page, { suspensions: [WAITING_REVIEW] })
  await enterCode(page)

  const card = page.getByRole('listitem').filter({ hasText: 'Dace' })
  await expect(card).toContainText('Asks for a review')
  await expect(card).toContainText('It was a club ride, not an ad')
  await expect(card).toContainText('If you can, let someone else review it.')
  await card.getByRole('button', { name: 'Keep it' }).click()
  await expect(toastRegion(page)).toContainText('Kept. They are told.')
  expect(server.calls.filter((c) => c.fn === 'answer_review').map((c) => c.body)).toEqual([
    { suspension: 's1', lift: false },
  ])
  await expect(card).toContainText('Review answered: kept')

  // Lifting early takes two taps.
  await card.getByRole('button', { name: 'Lift early' }).click()
  await card.getByRole('button', { name: 'Tap again to lift' }).click()
  await expect(toastRegion(page)).toContainText('Lifted. They are told.')
  expect(server.calls.filter((c) => c.fn === 'lift_suspension').map((c) => c.body)).toEqual([
    { rider: 'b3' },
  ])
  await expect(page.getByText('No account is suspended.')).toBeVisible()
})

test('a suspended rider sees why on Home, asks once for a review, and is told why a friend request is refused', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await start(page)
  const server = await mockModerationServer(page, { mine: SUSPENDED })
  await page.goto('/')

  const card = page.getByRole('region', { name: 'Your account is suspended' })
  await expect(card).toContainText('Threats to another rider')
  await expect(card).toContainText(
    `Until ${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(SUSPENDED_UNTIL)}`,
  )
  await expect(card).toContainText('SOS always works')
  await expectSosOnScreen(page)
  await card.getByRole('button', { name: 'Ask for a review' }).click()
  await page
    .locator('.sheet')
    .getByLabel('Why should it change? (optional)')
    .fill('I was defending myself')
  await button(page, 'Send').click()
  await expect(toastRegion(page)).toContainText('Sent. The answer comes to your inbox.')
  expect(server.calls.filter((c) => c.fn === 'ask_review').map((c) => c.body)).toEqual([
    { note: 'I was defending myself' },
  ])
  await expect(card).toContainText(/Review asked for on/)
  await expect(card.getByRole('button', { name: 'Ask for a review' })).toHaveCount(0)

  // The database refuses what reaches another rider; the app says why.
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/send_kin_request`, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({
          status: 204,
          headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
        })
      : route.fulfill({
          status: 403,
          headers: { 'access-control-allow-origin': '*' },
          contentType: 'application/json',
          body: JSON.stringify({
            code: '42501',
            message: 'account.suspended',
            details: null,
            hint: null,
          }),
        }),
  )
  await page.goto('/friends?tab=find')
  await page.getByRole('searchbox', { name: 'Name or nickname' }).fill('@laura.v')
  await button(page, 'Search').click()
  await page.getByRole('link', { name: /Laura Vītola/ }).click()
  await expect(page).toHaveURL(`/friends/${LAURA.id}?via=laura.v`)
  await button(page, 'Add friend').click()
  await expect(page.getByRole('alert')).toContainText(
    "Your account is suspended, so you can't do this now.",
  )
  expect(errors.filter((e) => !e.includes('403'))).toEqual([])
})

for (const lang of LANGUAGE_CODES) {
  test(`moderation and the suspension card fit a phone (${lang})`, async ({ page }, testInfo) => {
    await start(page, lang)
    await mockAdminServer(page, 'moderator', { verified: true })
    await mockModerationServer(page, {
      reports: [PROFILE_REPORT, RIDE_REPORT, MESSAGE_REPORT],
      suspensions: [WAITING_REVIEW],
      removals: [MESSAGE_REMOVAL],
      mine: SUSPENDED,
    })
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`), fullPage: true })
      await expectSosOnScreen(page)
    }

    await page.goto('/')
    await expect(page.getByRole('region', { name: text(lang, 'suspension.title') })).toBeVisible()
    await fits('suspended-home')

    await page.goto('/admin')
    await page.getByLabel(text(lang, 'admin.mfa.code')).fill(RIGHT_CODE)
    await page.getByRole('button', { name: text(lang, 'admin.mfa.send') }).click()
    await expect(page.getByRole('heading', { name: text(lang, 'admin.queue.title') })).toBeVisible()
    await expect(page.getByText('It was a club ride, not an ad')).toBeVisible()
    await fits('moderation')

    await page
      .getByRole('button', { name: text(lang, 'admin.queue.suspend') })
      .first()
      .click()
    await expect(page.locator('.sheet').getByRole('radiogroup')).toBeVisible()
    await fits('suspend-sheet')
  })
}
