import { expect, test, type Page } from '@playwright/test'
import { GUEST_STORAGE_KEY, INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  HOME_TITLE,
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  toastRegion,
} from './helpers'
import {
  ANDRIS,
  ANDRIS_CODE,
  BRUNO,
  ELINA,
  kinRow,
  LAURA,
  mockKinServer,
  NEW_CODE,
  type KinServer,
} from './kinMock'
import { mockProfileServer } from './profileMock'
import { riderTopic } from './realtimeMock'
import { mockSupabaseAuth, RIDER, startSignedIn, type AuthMock } from './supabaseMock'

/**
 * Friends (M2 task 1 and M3 task 3a: RK-155…RK-160, RK-106, RK-158) against a fake Supabase:
 * nothing here reaches the real project. The rules themselves (who can be found, silent
 * decline, blocks, codes, limits, who is told live) are tested in supabase/tests/.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const heading = (page: Page, level: 1 | 2, name: string | RegExp) =>
  page.getByRole('heading', { level, name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tab = (page: Page, name: string | RegExp) => page.getByRole('tab', { name })
const friendsRow = (page: Page) => page.getByRole('link', { name: /^Friends/ })
const sheet = (page: Page) => page.locator('.sheet')

let auth: AuthMock
let kin: KinServer

test.beforeEach(async ({ page }) => {
  auth = await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  kin = await mockKinServer(page, { kin: [kinRow(ELINA)] })
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
})

async function signIn(page: Page) {
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(RIDER.email)
  await page.getByLabel('Password', { exact: true }).fill('right-password')
  await button(page, 'Sign in & ride').click()
}

/** No Friends code ever travels in an address to Supabase: only in request bodies. */
function expectCodesOnlyInBodies() {
  for (const call of kin.calls) {
    expect(call.url).not.toMatch(new RegExp(`${ANDRIS_CODE}|${NEW_CODE}`, 'i'))
  }
}

test('a rider makes an invite in Find and copies a link to the root page with the code after #', async ({
  page,
  context,
}) => {
  const errors = collectErrors(page)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/sign-in')
  await signIn(page)
  await expect(heading(page, 1, HOME_TITLE)).toBeVisible()
  await page.getByRole('link', { name: 'Friends', exact: true }).click()
  await expect(heading(page, 1, 'Friends')).toBeVisible()
  await expect(tab(page, 'My friends')).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('listitem').filter({ hasText: 'Elīna' })).toContainText('Ténéré 700')

  await tab(page, 'Find').click()
  await expect(page).toHaveURL(/\/friends\?tab=find$/)
  await button(page, 'Create an invite').click()
  await expect(page.getByText('H4RV-9NQT')).toBeVisible()
  await expect(page.getByText('Works once, until 11 December.')).toBeVisible()

  await button(page, 'Copy link').click()
  await expect(toastRegion(page)).toContainText('Invite link copied.')
  const origin = new URL(page.url()).origin
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `${origin}/#kin=${NEW_CODE}`,
  )

  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)
  expectCodesOnlyInBodies()
  expect(errors).toEqual([])
})

test('an invite link opened before signing in waits through Sign in; it becomes a request the rider accepts', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await page.goto('/#kin=k7qm-4xpa')
  await expect(page).toHaveURL(/\/sign-in$/)
  await expect(button(page, 'Sign in & ride')).toBeVisible()
  // The code left the address at once: not in history, a bookmark or a screenshot.
  expect(page.url()).not.toContain('kin=')

  await signIn(page)
  await expect(heading(page, 1, 'Friends')).toBeVisible()
  await expect(heading(page, 2, 'Andris Ozols invited you to be friends')).toBeVisible()
  await expect(page.getByText(ANDRIS.bike_model!)).toBeVisible()
  expect(kin.calls.filter((c) => c.fn === 'open_kin_invite')).toEqual([
    expect.objectContaining({ body: { code: ANDRIS_CODE } }),
  ])
  // Opening it made Andris's request: it also waits in Requests.
  await expect(tab(page, /^Requests\s*1$/)).toBeVisible()

  await button(page, 'Add as friend').click()
  await expect(toastRegion(page)).toContainText('You and Andris Ozols are now friends.')
  await expect(heading(page, 2, 'Andris Ozols invited you to be friends')).toHaveCount(0)
  await expect(page.getByRole('listitem').filter({ hasText: 'Andris Ozols' })).toBeVisible()
  await expect(tab(page, 'Requests')).toHaveAccessibleName('Requests')
  expect(kin.calls.filter((c) => c.fn === 'answer_kin_request')).toEqual([
    expect.objectContaining({ body: { sender: ANDRIS.id, accept: true } }),
  ])

  // Answered: going Home stays Home.
  await page.getByRole('link', { name: 'Home' }).click()
  await expect(heading(page, 1, HOME_TITLE)).toBeVisible()

  await expectTouchTargets(page)
  expectCodesOnlyInBodies()
  expect(errors).toEqual([])
})

test("a guest's invite waits for sign-in; unanswered, it waits in Requests with a badge on Home, and Decline is silent", async ({
  page,
}) => {
  const errors = collectErrors(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), GUEST_STORAGE_KEY)
  await page.goto('/#kin=K7QM-4XPA')
  await expect(heading(page, 1, 'Friends')).toBeVisible()
  await expect(
    page.getByText('Sign in to answer the friend invite you opened. It waits here until you do.'),
  ).toBeVisible()
  expect(kin.calls).toEqual([])

  // The rest of the app stays usable.
  await page.getByRole('link', { name: 'Quest' }).click()
  await expect(heading(page, 1, 'Quest')).toBeVisible()

  await page.goto('/sign-in')
  await signIn(page)
  await expect(heading(page, 2, 'Andris Ozols invited you to be friends')).toBeVisible()

  // Not answered now: Home shows the request waiting, and the row opens Requests.
  await page.getByRole('link', { name: 'Home' }).click()
  await expect(friendsRow(page)).toHaveAccessibleName(/^Friends,\s*1 request$/)
  await friendsRow(page).click()
  await expect(page).toHaveURL(/\/friends\?tab=requests$/)
  await expect(tab(page, /^Requests/)).toHaveAttribute('aria-selected', 'true')
  // The invite was used up when it was opened: no card again, just the request.
  await expect(heading(page, 2, 'Andris Ozols invited you to be friends')).toHaveCount(0)
  await expect(heading(page, 2, 'Waiting for you')).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  await button(page, "Decline Andris Ozols's request").click()
  await expect(toastRegion(page)).toContainText("Declined. Andris Ozols isn't told.")
  await expect(
    page.getByText('No requests right now. Find a rider you know, or invite one.'),
  ).toBeVisible()
  // Declined, not deleted: to Andris it still looks open.
  expect(kin.requests).toEqual([expect.objectContaining({ sender: ANDRIS.id, status: 'declined' })])

  await page.getByRole('link', { name: 'Home' }).click()
  await expect(friendsRow(page)).toHaveAccessibleName('Friends')
  expect(errors).toEqual([])
})

test('Find: a full nickname finds a rider, a part of a name only riders who chose Everyone; Add friend, then Withdraw', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await startSignedIn(page)
  await page.goto('/friends?tab=find')
  const search = page.getByRole('searchbox', { name: 'Name or nickname' })
  // Nobody to suggest: the section isn't there.
  await expect(search).toBeVisible()
  await expect(heading(page, 2, "Riders you've ridden with")).toHaveCount(0)

  // Laura can only be found by her full @handle.
  await search.fill('Laur')
  await button(page, 'Search').click()
  await expect(page.getByText('No rider found. Try their full nickname.')).toBeVisible()
  await search.fill('@Laura.V ')
  await button(page, 'Search').click()
  const found = page.getByRole('list', { name: 'Riders found' })
  await expect(found.getByRole('listitem')).toHaveCount(1)
  await expect(found).toContainText('Laura Vītola')
  await expect(found).toContainText('@laura.v')
  await expect(found).toContainText('Monster 821')
  expect(kin.calls.filter((c) => c.fn === 'search_riders').map((c) => c.body)).toEqual([
    { query: 'laur' },
    { query: 'laura.v' },
  ])

  // Bruno chose Everyone: a part of his name finds him.
  await search.fill('bru')
  await button(page, 'Search').click()
  await expect(found).toContainText('Bruno Kalniņš')
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  await search.fill('@laura.v')
  await button(page, 'Search').click()
  await found.getByRole('link', { name: /Laura Vītola/ }).click()
  await expect(page).toHaveURL(`/friends/${LAURA.id}?via=laura.v`)
  await expect(heading(page, 1, 'Laura Vītola')).toBeVisible()
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)
  await button(page, 'Add friend').click()
  await expect(toastRegion(page)).toContainText('Request sent to Laura Vītola.')
  await expect(page.getByText('Request sent', { exact: true })).toBeVisible()
  expect(kin.calls.filter((c) => c.fn === 'send_kin_request').map((c) => c.body)).toEqual([
    { rider: LAURA.id, found_with: 'laura.v' },
  ])

  await page.goto('/friends?tab=requests')
  await expect(heading(page, 2, 'Sent by you')).toBeVisible()
  // Two taps: the first only says from when Laura can be asked again.
  await button(page, 'Withdraw your request to Laura Vītola').click()
  await expect(
    page.getByText(/If you withdraw it, you can ask Laura Vītola again from/),
  ).toBeVisible()
  expect(kin.calls.filter((c) => c.fn === 'withdraw_kin_request')).toEqual([])
  await button(page, 'Tap again to withdraw').click()
  await expect(toastRegion(page)).toContainText('Your request to Laura Vītola is withdrawn.')
  expect(kin.requests).toEqual([])
  expect(errors).toEqual([])
})

test('Find: when the searches of the hour are used up, it says so', async ({ page }) => {
  await startSignedIn(page)
  await page.goto('/friends?tab=find')
  kin.searchesLeft = 0
  await page.getByRole('searchbox', { name: 'Name or nickname' }).fill('@bruno.k')
  await button(page, 'Search').click()
  await expect(page.getByRole('alert')).toHaveText(
    "That's a lot of searches. Wait a while, then try again.",
  )
  await expect(page.getByRole('list', { name: 'Riders found' })).toHaveCount(0)
})

test('a request arrives live: the Requests count and the Home badge change without a reload', async ({
  page,
}) => {
  const errors = collectErrors(page)
  await startSignedIn(page)
  await page.goto('/friends')
  await expect(page.getByRole('listitem').filter({ hasText: 'Elīna' })).toBeVisible()

  // The app listens on the rider's own private topic, signed in, and on nothing else.
  await expect.poll(() => auth.realtime.joins.length).toBeGreaterThan(0)
  for (const join of auth.realtime.joins) {
    expect(join.topic).toBe(riderTopic(RIDER.id))
    expect(join.payload).toMatchObject({
      config: { private: true },
      access_token: expect.stringMatching(/\./),
    })
  }
  await expect(tab(page, 'Requests')).toHaveAccessibleName('Requests')

  kin.ask(BRUNO)
  expect(auth.realtime.kinChanged(RIDER.id)).toBe(true)
  await expect(tab(page, /^Requests\s*1$/)).toBeVisible()
  await tab(page, /^Requests/).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Bruno Kalniņš' })).toBeVisible()

  await page.getByRole('link', { name: 'Home' }).click()
  await expect(friendsRow(page)).toHaveAccessibleName(/^Friends,\s*1 request$/)
  kin.ask(LAURA)
  expect(auth.realtime.kinChanged(RIDER.id)).toBe(true)
  await expect(friendsRow(page)).toHaveAccessibleName(/^Friends,\s*2 requests$/)
  expect(errors).toEqual([])
})

test('Block asks first, declines their request silently, and lists them in Settings › Privacy › Blocked riders with Unblock', async ({
  page,
}) => {
  const errors = collectErrors(page)
  kin.ask(BRUNO)
  await startSignedIn(page)
  await page.goto(`/friends/${BRUNO.id}`)
  await expect(heading(page, 1, 'Bruno Kalniņš')).toBeVisible()
  await expect(page.getByText('Bruno Kalniņš asked to be your friend.')).toBeVisible()

  await button(page, 'Block this rider').click()
  const confirm = page.getByRole('dialog', { name: 'Block Bruno Kalniņš?' })
  await expect(confirm).toContainText("They aren't told.")
  await expect(sheet(page)).toHaveClass(/is-open/)
  await button(page, 'Cancel').click()
  await expect(sheet(page)).not.toHaveClass(/is-open/)
  expect(kin.calls.some((c) => c.fn === 'block_rider')).toBe(false)

  await button(page, 'Block this rider').click()
  await expect(sheet(page)).toHaveClass(/is-open/)
  await button(page, 'Block').click()
  await expect(toastRegion(page)).toContainText('Bruno Kalniņš is blocked.')
  await expect(sheet(page)).not.toHaveClass(/is-open/)
  await expect(
    page.getByText("You blocked this rider. They can't find you or send you requests."),
  ).toBeVisible()
  // Declined, not deleted: to Bruno his request still looks open.
  expect(kin.requests).toEqual([expect.objectContaining({ sender: BRUNO.id, status: 'declined' })])

  await page.goto('/settings/privacy')
  await page.getByRole('link', { name: 'Blocked riders' }).click()
  await expect(heading(page, 1, 'Blocked riders')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Bruno Kalniņš' })).toContainText(
    'Blocked 7 December',
  )
  await expectNoHorizontalOverflow(page)
  await expectTouchTargets(page)

  await button(page, 'Unblock Bruno Kalniņš').click()
  await expect(toastRegion(page)).toContainText('Bruno Kalniņš is unblocked.')
  await expect(page.getByText("You haven't blocked anyone.")).toBeVisible()
  expect(kin.blocked).toEqual([])
  expect(errors).toEqual([])
})

test("a typed code that doesn't work says why; removing a friend takes two taps", async ({
  page,
}) => {
  await startSignedIn(page)
  await page.goto('/friends?tab=find')

  await page.getByRole('textbox', { name: 'Invite code' }).fill('zzzz-zzz2')
  await button(page, 'Look it up').click()
  await expect(page.getByText(/This invite doesn't work/)).toBeVisible()
  await button(page, 'OK').click()
  await expect(page.getByText(/This invite doesn't work/)).toHaveCount(0)

  await tab(page, 'My friends').click()
  await button(page, 'Remove Elīna from your friends').click()
  await button(page, 'Tap again to remove Elīna from your friends').click()
  await expect(toastRegion(page)).toContainText('You and Elīna are no longer friends.')
  await expect(page.getByText('No friends yet. Invite a rider you know.')).toBeVisible()
})
