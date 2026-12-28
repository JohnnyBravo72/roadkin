import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { groupRow, memberRow, mockGroupsServer, type GroupRow } from './groupsMock'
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
import { inboxRow, mockInboxServer } from './inboxMock'
import { mockKinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * Groups for members (M7 task 7, RK-204, RK-224; D53, D71): Home › Groups with My groups,
 * Invitations and Find, Create a group, a group's page with its members, joining, asking,
 * leaving, the change still waiting, and Report group. Who sees whom, and that a declined or
 * banned rider is never told, is the database's rule (supabase/tests/groups*.test.sql).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const sheet = (page: Page) => page.getByRole('dialog')

async function start(page: Page, lang = 'en') {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockKinServer(page, {})
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
}

const ALISE = '00000000-0000-4000-8000-0000000000b2'

const LISTED = (extra: Partial<GroupRow> = {}) =>
  groupRow({
    id: 'g1',
    name: 'Gaujas līkumi',
    description: 'Sunday rides along the Gauja, steady pace.',
    region: 'vidzeme',
    members: 12,
    join_mode: 'ask',
    ...extra,
  })

const INVITE = groupRow({
  id: 'g2',
  name: 'Tuvākie',
  region: 'riga',
  members: 4,
  join_mode: 'invite',
  my_status: 'invited',
  invited_by: ALISE,
  invited_by_name: 'Alise Kalniņa',
})

const OPENING = { pending_join_mode: 'anyone' as const, pending_from: '2027-01-15T10:00:00Z' }

const MEMBERS = [
  memberRow({ rider_id: ALISE, display_name: 'Alise Kalniņa', handle: 'alise', role: 'owner' }),
  memberRow({ rider_id: RIDER.id, display_name: 'Anna Ozola', handle: 'anna' }),
  memberRow({ rider_id: 'c3', display_name: 'Kaspars Bērziņš', role: 'admin' }),
]

test('Groups waits on Home until it is open to the rider', async ({ page }) => {
  await start(page)
  await mockGroupsServer(page, { open: false })
  await page.goto('/')
  await expect(page.getByRole('link', { name: /^Friends/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Groups/ })).toHaveCount(0)
  await page.goto('/groups')
  await expect(page.getByText('Groups are open to a few test riders first.')).toBeVisible()
  await expect(page.getByRole('tab')).toHaveCount(0)
})

test('Home counts the invitations; accepting says who will see what', async ({ page }) => {
  const errors = collectErrors(page)
  await start(page)
  const server = await mockGroupsServer(page, { groups: [{ ...INVITE }] })
  await page.goto('/')
  await page.getByRole('link', { name: 'Groups, 1 to answer' }).click()
  await expect(page).toHaveURL('/groups?tab=invites')
  await expect(page.getByRole('tab', { name: /Invitations/ })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(page.getByText('Alise Kalniņa invited you')).toBeVisible()

  await button(page, 'Accept').click()
  await expect(sheet(page)).toContainText(
    "Members will see your name, photo and nickname, even if your profile is private, and you'll see theirs.",
  )
  await sheet(page).getByRole('button', { name: 'Join', exact: true }).click()
  await expect(toastRegion(page)).toContainText("You're in the group")
  expect(server.calls.filter((call) => call.fn === 'answer_group_invite')).toEqual([
    { fn: 'answer_group_invite', body: { group_id: 'g2', accept: true } },
  ])
  await expect(page.getByText('No invitations right now.')).toBeVisible()
  await page.getByRole('tab', { name: 'My groups' }).click()
  await expect(page.getByRole('link', { name: /Tuvākie/ })).toBeVisible()
  expect(errors).toEqual([])
})

test('declining an invitation takes one tap', async ({ page }) => {
  await start(page)
  const server = await mockGroupsServer(page, {
    groups: [{ ...INVITE, invited_by: null, invited_by_name: null }],
  })
  await page.goto('/groups?tab=invites')
  await expect(page.getByText("You're invited", { exact: true })).toBeVisible()
  await button(page, 'Decline').click()
  await expect(toastRegion(page)).toContainText('Invitation declined')
  expect(server.calls.filter((call) => call.fn === 'answer_group_invite')).toEqual([
    { fn: 'answer_group_invite', body: { group_id: 'g2', accept: false } },
  ])
  await expect(page.getByText('No invitations right now.')).toBeVisible()
})

test('Find by name and region; asking shows the change still waiting', async ({ page }) => {
  await start(page)
  const server = await mockGroupsServer(page, {
    listed: [LISTED(OPENING), LISTED({ id: 'g5', name: 'Kurzemes ceļi', region: 'kurzeme' })],
  })
  await page.goto('/groups?tab=find')
  await expect(page.getByRole('link', { name: /Kurzemes ceļi/ })).toBeVisible()
  await page.getByRole('searchbox', { name: 'Group name' }).fill('līk')
  await button(page, 'Search').click()
  await button(page, 'Vidzeme').click()
  await expect(button(page, 'Vidzeme')).toHaveAttribute('aria-pressed', 'true')
  expect(server.calls.filter((call) => call.fn === 'find_groups').at(-1)?.body).toEqual({
    query: 'līk',
    in_region: 'vidzeme',
  })
  const row = page.getByRole('listitem').filter({ hasText: 'Gaujas līkumi' })
  await expect(row).toContainText('12 members · Vidzeme')
  await expect(row).toContainText('This group becomes open to anyone on 15 January')
  await expect(page.getByRole('link', { name: /Kurzemes ceļi/ })).toHaveCount(0)

  await row.getByRole('button', { name: 'Ask to join' }).click()
  await expect(sheet(page)).toContainText('The owner or an admin decides.')
  await expect(sheet(page)).toContainText('This group becomes open to anyone on 15 January')
  await sheet(page).getByRole('button', { name: 'Send request' }).click()
  await expect(toastRegion(page)).toContainText('Request sent')
  expect(
    server.calls.some((call) => call.fn === 'ask_to_join' && call.body.group_id === 'g1'),
  ).toBe(true)
  await page.getByRole('tab', { name: 'My groups' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Gaujas līkumi' })).toContainText(
    'Requested',
  )
})

test('Create a group: a name, a region and who can get in', async ({ page }) => {
  await start(page)
  const server = await mockGroupsServer(page)
  await page.goto('/groups')
  await page.getByRole('link', { name: 'Create a group' }).click()
  await expect(page).toHaveURL('/groups/new')

  await button(page, 'Create group').click()
  await expect(page.getByRole('alert')).toHaveText('A name has 3 to 40 characters.')
  await page.getByLabel('Name', { exact: true }).fill('  Nakts   pūces ')
  await button(page, 'Create group').click()
  await expect(page.getByRole('alert')).toHaveText('Pick a region.')
  await button(page, 'Latgale').click()
  await expect(page.getByRole('radio', { name: /Ask to join/ })).toBeChecked()
  await expect(
    page.getByText('A listed group needs an account at least 7 days old with a photo.', {
      exact: true,
    }),
  ).toBeVisible()

  server.next.create_group = 'group.not_ready'
  await button(page, 'Create group').click()
  await expect(page.getByRole('alert')).toContainText('Make it invite only, or add a photo first.')

  await page.getByRole('radio', { name: /Invite only/ }).check({ force: true })
  await expect(
    page.getByText('A listed group needs an account at least 7 days old with a photo.', {
      exact: true,
    }),
  ).toHaveCount(0)
  await button(page, 'Create group').click()
  await expect(page).toHaveURL('/groups/g-new-1')
  await expect(toastRegion(page)).toContainText('Group created')
  await expect(page.getByRole('heading', { name: 'Nakts pūces', level: 1 })).toBeVisible()
  await expect(page.getByText('This group is yours')).toBeVisible()
  expect(server.calls.filter((call) => call.fn === 'create_group').at(-1)?.body).toEqual({
    name: 'Nakts pūces',
    description: '',
    region: 'latgale',
    join_mode: 'invite',
  })
})

test("a member's page: who is in it, the change waiting, and Leave", async ({ page }) => {
  const errors = collectErrors(page)
  await start(page)
  const server = await mockGroupsServer(page, {
    groups: [LISTED({ ...OPENING, my_status: 'member', my_role: 'member' })],
    members: { g1: MEMBERS },
  })
  await page.goto('/groups/g1')
  await expect(page.getByRole('heading', { name: 'Gaujas līkumi', level: 1 })).toBeVisible()
  await expect(page.locator('.group-head__facts')).toHaveText('12 members · Vidzeme')
  await expect(page.locator('.fact-chips')).toContainText('Ask to join')
  await expect(page.getByText('Sunday rides along the Gauja, steady pace.')).toBeVisible()
  const opening = page.getByRole('status').filter({ hasText: 'becomes open to anyone' })
  await expect(opening).toContainText('This group becomes open to anyone on 15 January')
  await expect(opening).toContainText("Members who don't want that can leave before then.")

  const members = page.getByRole('region', { name: 'Members' })
  await expect(members.getByRole('link', { name: /Alise Kalniņa/ })).toContainText('Owner')
  await expect(members.getByRole('link', { name: /Kaspars Bērziņš/ })).toContainText('Admin')
  // The rider's own row says You and opens nothing.
  await expect(members.getByText('Anna Ozola')).toBeVisible()
  await expect(members.getByRole('link', { name: /Anna Ozola/ })).toHaveCount(0)

  await page.getByRole('button', { name: 'Leave group' }).last().click()
  await expect(sheet(page)).toContainText(
    "Nobody is told. You'll no longer see its members, and they won't see you.",
  )
  await sheet(page).getByRole('button', { name: 'Leave group' }).click()
  await expect(page).toHaveURL('/groups')
  await expect(toastRegion(page)).toContainText("You're no longer in the group")
  expect(server.calls.some((call) => call.fn === 'leave_group')).toBe(true)
  await expect(sheet(page)).not.toHaveClass(/is-open/)
  expect(errors).toEqual([])
})

test('an owner leaving is told who takes the group over, or that it goes', async ({ page }) => {
  await start(page)
  await mockGroupsServer(page, {
    groups: [
      LISTED({ my_status: 'member', my_role: 'owner' }),
      LISTED({ id: 'g3', name: 'Solo', members: 1, my_status: 'member', my_role: 'owner' }),
    ],
  })
  await page.goto('/groups/g1')
  await expect(page.getByRole('button', { name: 'Report this group' })).toHaveCount(0)
  await button(page, 'Leave group').click()
  await expect(sheet(page)).toContainText(
    'The group is yours: it passes to the longest-serving admin, or else member.',
  )
  await button(page, 'Stay').click()
  await page.goto('/groups/g3')
  await button(page, 'Leave group').click()
  await expect(sheet(page)).toContainText('Nobody else is in it: the group will be deleted.')
})

test('a request taken back says when the rider may ask again', async ({ page }) => {
  await start(page)
  const server = await mockGroupsServer(page, { groups: [LISTED({ my_status: 'requested' })] })
  await page.goto('/groups/g1')
  await expect(page.getByText('Request sent. The owner or an admin decides.')).toBeVisible()
  await button(page, 'Withdraw request').click()
  await expect(sheet(page)).toContainText('You can ask again only 30 days after you asked.')
  await sheet(page).getByRole('button', { name: 'Withdraw request' }).click()
  await expect(toastRegion(page)).toContainText('Request withdrawn')
  await expect(page.getByText(/^You can ask to join again from \d+ \w+\.$/)).toBeVisible()
  await expect(button(page, 'Ask to join')).toHaveCount(0)
  expect(server.calls.some((call) => call.fn === 'leave_group')).toBe(true)
})

test('Report group, from its page', async ({ page }) => {
  await start(page)
  const server = await mockGroupsServer(page, { listed: [LISTED()] })
  await page.goto('/groups/g1')
  await expect(button(page, 'Ask to join')).toBeVisible()
  await button(page, 'Report this group').click()
  await sheet(page).getByRole('radio', { name: 'Spam' }).click()
  await sheet(page).getByRole('button', { name: 'Send report' }).click()
  await expect(toastRegion(page)).toContainText('Thanks. A moderator will look at it.')
  expect(server.calls.filter((call) => call.fn === 'report_group')).toEqual([
    { fn: 'report_group', body: { grp: 'g1', reason: 'spam' } },
  ])
})

test('Report group says which part is wrong', async ({ page }) => {
  await start(page)
  const server = await mockGroupsServer(page, { listed: [LISTED()] })
  await page.goto('/groups/g1')
  await button(page, 'Report this group').click()
  await expect(sheet(page).getByRole('radio', { name: 'Its photo' })).toHaveCount(0)
  await sheet(page).getByRole('radio', { name: 'Its description' }).click()
  await sheet(page).getByRole('radio', { name: 'Harassment or threats' }).click()
  await sheet(page).getByRole('button', { name: 'Send report' }).click()
  await expect(toastRegion(page)).toContainText('Thanks. A moderator will look at it.')
  expect(
    server.calls.filter((call) => call.fn === 'report_group').map((call) => call.body),
  ).toEqual([{ grp: 'g1', reason: 'harassment', part: 'description' }])
})

test("a group the rider can't open says only that", async ({ page }) => {
  await start(page)
  await mockGroupsServer(page)
  await page.goto('/groups/nowhere')
  await expect(page.getByRole('heading', { name: "This group can't be opened" })).toBeVisible()
  await page.getByRole('link', { name: 'Back to Groups' }).click()
  await expect(page).toHaveURL('/groups')
})

test("the inbox says a group is becoming more open, and opens the group's page", async ({
  page,
}) => {
  await start(page)
  await mockGroupsServer(page, {
    groups: [LISTED({ ...OPENING, my_status: 'member', my_role: 'member' })],
    members: { g1: MEMBERS },
  })
  await mockInboxServer(page, [
    inboxRow('group_opening', { group_id: 'g1', destination_name: 'Gaujas līkumi' }),
  ])
  await page.goto('/inbox')
  await page.getByRole('link', { name: /Group becoming more open: Gaujas līkumi/ }).click()
  await expect(page).toHaveURL('/groups/g1')
  await expect(page.getByText('This group becomes open to anyone on 15 January')).toBeVisible()
})

for (const lang of LANGUAGE_CODES) {
  test(`groups fit a phone (${lang})`, async ({ page }, testInfo) => {
    await start(page, lang)
    await mockGroupsServer(page, {
      groups: [
        LISTED({ ...OPENING, my_status: 'member', my_role: 'admin' }),
        { ...INVITE, ...OPENING, pending_join_mode: 'ask' },
      ],
      listed: [
        LISTED({ ...OPENING, my_status: 'member', my_role: 'admin' }),
        LISTED({ id: 'g5', name: 'Kurzemes ceļi', region: 'kurzeme', join_mode: 'anyone' }),
      ],
      members: { g1: MEMBERS },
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
    await expect(
      page.getByRole('link', { name: new RegExp(`^${text(lang, 'groups.title')}`) }),
    ).toBeVisible()
    await fits('home')

    await page.goto('/groups')
    await expect(page.getByRole('link', { name: /Gaujas līkumi/ })).toBeVisible()
    await fits('mine')
    await page.goto('/groups?tab=invites')
    await expect(page.getByRole('link', { name: /Tuvākie/ })).toBeVisible()
    await fits('invites')
    await page.goto('/groups?tab=find')
    await expect(page.getByRole('link', { name: /Kurzemes ceļi/ })).toBeVisible()
    await fits('find')
    await page.getByRole('button', { name: text(lang, 'groups.find.join') }).click()
    await expect(sheet(page)).toBeVisible()
    await fits('join')

    await page.goto('/groups/g1')
    await expect(
      page.getByRole('region', { name: text(lang, 'groups.page.members') }),
    ).toBeVisible()
    await fits('page')
    await page
      .getByRole('button', { name: text(lang, 'groups.page.leave') })
      .last()
      .click()
    await expect(sheet(page)).toBeVisible()
    await fits('leave')

    await page.goto('/groups/new')
    await expect(page.getByRole('heading', { name: text(lang, 'groups.form.title') })).toBeVisible()
    await fits('create')
  })
}
