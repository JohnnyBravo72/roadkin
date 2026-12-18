import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { collectErrors, startInLanguage, toastRegion } from './helpers'
import { inboxRow, mockInboxServer } from './inboxMock'
import { BRUNO, kinRow, mockKinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockReportsServer } from './reportsMock'
import { mockRideOutServer, rideRow } from './rideOutMock'
import { mockSupabaseAuth, startSignedIn } from './supabaseMock'

/**
 * Report (M7 task 3, RK-106, RK-223, D74): a rider, a ride-out, and a ride the rider was taken off,
 * which they can't open any more. The reporter only hears that it went.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

async function start(page: Page) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockKinServer(page, { kin: [kinRow(BRUNO)] })
  const reports = await mockReportsServer(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, 'en')
  await startSignedIn(page)
  return reports
}

const sheet = (page: Page) => page.getByRole('dialog')

async function report(page: Page, opener: string, reason: string, note = '') {
  await page.getByRole('button', { name: opener }).click()
  await expect(sheet(page)).toContainText("The rider isn't told who reported them.")
  await expect(sheet(page)).toContainText('Hold SOS or call 112')
  const send = sheet(page).getByRole('button', { name: 'Send report' })
  await expect(send).toBeDisabled()
  await sheet(page).getByRole('radio', { name: reason }).click()
  if (note) await sheet(page).getByLabel('What happened? (optional)').fill(note)
  await send.click()
}

test('a rider is reported from their screen, and the reporter only hears thanks', async ({
  page,
}) => {
  const errors = collectErrors(page)
  const reports = await start(page)
  await page.goto(`/friends/${BRUNO.id}`)
  await report(page, `Report ${BRUNO.display_name}`, 'Harassment or threats', 'Kept messaging me')
  await expect(toastRegion(page)).toContainText('Thanks. A moderator will look at it.')
  expect(reports.sent).toEqual([
    {
      fn: 'report_rider',
      body: { rider: BRUNO.id, reason: 'harassment', note: 'Kept messaging me' },
    },
  ])
  expect(errors).toEqual([])
})

test('a ride-out that can be seen, and one that can no longer be opened (D74)', async ({
  page,
}) => {
  const reports = await start(page)
  const ride = rideRow('Sigulda', {
    leader_id: BRUNO.id,
    leader_name: BRUNO.display_name,
    my_role: null,
    visibility: 'everyone',
  })
  await mockRideOutServer(page, { rides: [ride] })
  await page.goto(`/ride/${ride.id}`)
  await report(page, 'Report this ride-out', 'Dangerous riding')
  await expect(toastRegion(page)).toContainText('Thanks.')

  // Taken off it: the page says only that it can't be opened, and still takes a report.
  const gone = '0f8e2c4a-6b1d-4e3f-9a7c-5d2b8e1f4a6c'
  await page.goto(`/ride/${gone}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("This ride-out can't be opened")
  await report(page, 'Report this ride-out', 'Something else')
  expect(reports.sent.map(({ fn, body }) => [fn, body.ride])).toEqual([
    ['report_ride_out', ride.id],
    ['report_ride_out', gone],
  ])
})

test('from the inbox, a ride the rider was taken off; the answers that are no thanks', async ({
  page,
}) => {
  const reports = await start(page)
  const removed = inboxRow('ride_removed', { destination_name: 'Kolka' })
  await mockInboxServer(page, [removed])
  await page.goto('/inbox')
  await report(page, 'Report this ride-out', 'Spam or ads')
  expect(reports.sent).toEqual([
    { fn: 'report_from_inbox', body: { notification: removed.id, reason: 'spam' } },
  ])

  reports.answer = 'daily_limit'
  await report(page, 'Report this ride-out', 'Spam or ads')
  await expect(sheet(page).getByRole('alert')).toHaveText(/sent 10 reports today/)
  reports.answer = 'not_found'
  await sheet(page).getByRole('button', { name: 'Send report' }).click()
  await expect(sheet(page).getByRole('alert')).toHaveText(/can't be reported any more/)
})
