import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  groupRow,
  memberRow,
  mockGroupPhotos,
  mockGroupsServer,
  type GroupRow,
  type MemberRow,
} from './groupsMock'
import {
  expectNoHorizontalOverflow,
  expectSosOnScreen,
  expectTouchTargets,
  expectWordsFit,
  LANGUAGE_CODES,
  startInLanguage,
  text,
  toastRegion,
} from './helpers'
import { BRUNO, ELINA, kinRow, LAURA, mockKinServer } from './kinMock'
import { expectNoMetadata, phonePhoto } from './phonePhoto'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * Groups for owners and admins (M7 task 8, RK-222): requests on top, inviting friends, what can be
 * done about a member, and who can get in. Who may do what, and who is told, is the database's
 * rule (supabase/tests/groups*.test.sql).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const sheet = (page: Page) => page.getByRole('dialog')

async function start(page: Page, lang = 'en') {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockKinServer(page, { kin: [kinRow(ELINA), kinRow(LAURA)] })
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
}

const OWNED = (extra: Partial<GroupRow> = {}) =>
  groupRow({
    id: 'g1',
    name: 'Gaujas līkumi',
    members: 3,
    join_mode: 'ask',
    my_status: 'member',
    my_role: 'owner',
    open_requests: 1,
    ...extra,
  })

const members = (): MemberRow[] => [
  memberRow({ rider_id: RIDER.id, display_name: 'Anna Ozola', role: 'owner' }),
  memberRow({ rider_id: 'c3', display_name: 'Kaspars Bērziņš', role: 'admin' }),
  memberRow({ rider_id: ELINA.id, display_name: ELINA.display_name, handle: ELINA.handle }),
  memberRow({
    rider_id: BRUNO.id,
    display_name: BRUNO.display_name,
    handle: BRUNO.handle,
    status: 'requested',
    joined_at: null,
    asked_at: '2026-12-17T10:00:00Z',
  }),
]

test('requests come first: Accept lets the rider in, Decline tells nobody', async ({ page }) => {
  await start(page)
  const list = members()
  list.push(
    memberRow({
      rider_id: 'd4',
      display_name: 'Dace',
      status: 'requested',
      joined_at: null,
      asked_at: '2026-12-18T09:00:00Z',
    }),
  )
  const server = await mockGroupsServer(page, { groups: [OWNED()], members: { g1: list } })
  await page.goto('/groups/g1')
  const requests = page.getByRole('region', { name: '2 riders ask to join' })
  await expect(requests).toContainText('Bruno Kalniņš')
  await expect(requests).toContainText('Asked on 17 December')

  await requests
    .getByRole('listitem')
    .filter({ hasText: 'Bruno' })
    .getByRole('button', { name: 'Accept' })
    .click()
  await expect(toastRegion(page)).toContainText('Bruno Kalniņš is in the group')
  await expect(page.getByRole('region', { name: 'Members' })).toContainText('Bruno Kalniņš')

  await page
    .getByRole('region', { name: '1 rider asks to join' })
    .getByRole('button', { name: 'Decline' })
    .click()
  await expect(toastRegion(page)).toContainText('Request declined. Nobody is told.')
  await expect(page.getByRole('region', { name: /asks? to join/ })).toHaveCount(0)
  expect(
    server.calls.filter((call) => call.fn === 'answer_join_request').map((call) => call.body),
  ).toEqual([
    { group_id: 'g1', rider: BRUNO.id, accept: true },
    { group_id: 'g1', rider: 'd4', accept: false },
  ])
})

test('Invite friends lists the friends not in the group yet', async ({ page }) => {
  await start(page)
  const server = await mockGroupsServer(page, {
    groups: [OWNED({ open_requests: 0 })],
    members: { g1: members() },
  })
  await page.goto('/groups/g1')
  await button(page, 'Invite friends').click()
  await expect(sheet(page)).toContainText(
    'Only friends can be invited. They see that the invitation is from you.',
  )
  // Elīna is in the group already: only Laura is offered.
  await expect(sheet(page).getByText(ELINA.display_name)).toHaveCount(0)
  await sheet(page)
    .getByRole('listitem')
    .filter({ hasText: LAURA.display_name })
    .getByRole('button', { name: 'Invite' })
    .click()
  await expect(sheet(page)).toContainText('Invited')
  expect(
    server.calls.filter((call) => call.fn === 'invite_to_group').map((call) => call.body),
  ).toEqual([{ group_id: 'g1', rider: LAURA.id }])
})

test('an invite to someone who asked already says to answer the request', async ({ page }) => {
  await start(page)
  const server = await mockGroupsServer(page, {
    groups: [OWNED({ open_requests: 0 })],
    members: { g1: members() },
  })
  server.next.invite_to_group = 'asked'
  await page.goto('/groups/g1')
  await button(page, 'Invite friends').click()
  await sheet(page).getByRole('button', { name: 'Invite' }).click()
  await expect(sheet(page)).toContainText(
    `${LAURA.display_name} asked to join already: answer the request.`,
  )
})

test('the owner manages a member: admin rights, Remove and Ban say first what happens', async ({
  page,
}) => {
  await start(page)
  const server = await mockGroupsServer(page, {
    groups: [OWNED({ open_requests: 0 })],
    members: { g1: members() },
  })
  await page.goto('/groups/g1')
  await button(page, `Manage ${ELINA.display_name}`).click()
  await sheet(page).getByRole('button', { name: 'Make admin' }).click()
  await expect(toastRegion(page)).toContainText(`${ELINA.display_name} has admin rights now`)

  await button(page, 'Manage Kaspars Bērziņš').click()
  await sheet(page).getByRole('button', { name: 'Remove from group' }).click()
  await expect(sheet(page)).toContainText(
    'Kaspars Bērziņš leaves the group and nobody is told. They can ask or be invited again later.',
  )
  await sheet(page).getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(toastRegion(page)).toContainText('Kaspars Bērziņš is no longer in the group')

  await button(page, `Manage ${ELINA.display_name}`).click()
  await sheet(page).getByRole('button', { name: 'Ban from group' }).click()
  await expect(sheet(page)).toContainText("can't ask to join again. Nobody is told.")
  const ban = sheet(page).getByRole('button', { name: 'Ban', exact: true })
  await expect(ban).toHaveClass(/btn-danger/)
  await ban.click()
  await expect(toastRegion(page)).toContainText(`${ELINA.display_name} is banned from the group`)
  expect(
    server.calls.filter((call) => call.fn === 'remove_from_group').map((call) => call.body),
  ).toEqual([
    { group_id: 'g1', rider: 'c3', ban: false },
    { group_id: 'g1', rider: ELINA.id, ban: true },
  ])
})

test('handing over says why when the account is too new', async ({ page }) => {
  await start(page)
  const server = await mockGroupsServer(page, {
    groups: [OWNED({ open_requests: 0 })],
    members: { g1: members() },
  })
  server.next.hand_over_group = 'not_ready'
  await page.goto('/groups/g1')
  await button(page, `Manage ${ELINA.display_name}`).click()
  await sheet(page).getByRole('button', { name: 'Hand the group over' }).click()
  await expect(sheet(page)).toContainText(
    `${ELINA.display_name} becomes the owner. You keep admin rights.`,
  )
  await sheet(page).getByRole('button', { name: 'Hand it over' }).click()
  await expect(sheet(page).getByRole('alert')).toHaveText(
    'A listed group goes only to an account at least 7 days old with a photo.',
  )
})

test('a more open mode says members are told and when it applies', async ({ page }) => {
  await start(page)
  const server = await mockGroupsServer(page, {
    groups: [OWNED({ open_requests: 0 })],
    members: { g1: members() },
  })
  await page.goto('/groups/g1')
  await button(page, 'Change').click()
  await sheet(page).getByText('Anyone can join', { exact: true }).click()
  await expect(sheet(page)).toContainText('Every member is told now, and it applies in 24 hours')
  await sheet(page).getByRole('button', { name: 'Save' }).click()
  await expect(toastRegion(page)).toContainText(/Members are told\. It applies on \d+ \w+\./)
  await expect(
    page.getByRole('status').filter({ hasText: 'becomes open to anyone' }),
  ).toContainText("Members were told, so anyone who doesn't want that can leave first.")
  expect(
    server.calls.filter((call) => call.fn === 'set_join_mode').map((call) => call.body),
  ).toEqual([{ group_id: 'g1', join_mode: 'anyone' }])
})

test('an admin manages members only, and has no say on who can get in', async ({ page }) => {
  await start(page)
  const list = members().map((one) =>
    one.rider_id === RIDER.id
      ? { ...one, role: 'admin' as const }
      : one.rider_id === 'c3'
        ? { ...one, role: 'owner' as const }
        : one,
  )
  await mockGroupsServer(page, {
    groups: [OWNED({ my_role: 'admin', open_requests: 1 })],
    members: { g1: list },
  })
  await page.goto('/groups/g1')
  await expect(page.getByRole('region', { name: '1 rider asks to join' })).toBeVisible()
  await expect(button(page, `Manage ${ELINA.display_name}`)).toBeVisible()
  await expect(button(page, 'Manage Kaspars Bērziņš')).toHaveCount(0)
  await expect(button(page, 'Change')).toHaveCount(0)
})

test("Home's pill counts invitations and requests together", async ({ page }) => {
  await start(page)
  await mockGroupsServer(page, {
    groups: [
      OWNED({ open_requests: 2 }),
      groupRow({ id: 'g2', name: 'Tuvākie', join_mode: 'invite', my_status: 'invited' }),
    ],
    members: { g1: members() },
  })
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Groups, 3 to answer' })).toBeVisible()
  await page.goto('/groups')
  await expect(page.getByRole('img', { name: '2 riders ask to join' })).toBeVisible()
})

test('the owner edits the name, what it is about and the photo', async ({ page }) => {
  await start(page)
  const server = await mockGroupsServer(page, {
    groups: [OWNED({ open_requests: 0 })],
    members: { g1: members() },
  })
  await mockGroupPhotos(page, server)
  await page.goto('/groups/g1')
  await page.getByRole('link', { name: 'Edit group' }).click()
  await expect(page).toHaveURL('/groups/g1/edit')
  await page.getByLabel('Name', { exact: true }).fill('Gaujas līkumi un krasti')
  await page.getByLabel('About the group (optional)').fill('Sunday rides, steady pace.')
  const photo = await phonePhoto(page)
  await page.locator('input[type="file"]').setInputFiles({
    name: 'IMG_2041.jpg',
    mimeType: 'image/jpeg',
    buffer: photo,
  })
  await expect(page.locator('.group-badge img')).toBeVisible()
  await button(page, 'Save').click()
  await expect(page).toHaveURL('/groups/g1')
  await expect(toastRegion(page)).toContainText('Saved')
  await expect(
    page.getByRole('heading', { name: 'Gaujas līkumi un krasti', level: 1 }),
  ).toBeVisible()
  await expect(page.locator('.group-head .group-badge img')).toBeVisible()

  const [name] = [...server.photos.keys()]
  expect(name).toMatch(new RegExp(`^${RIDER.id}/g1/\\d{13}\\.webp$`))
  expectNoMetadata(server.photos.get(name)!.bytes)
  expect(server.calls.filter((call) => call.fn === 'edit_group').map((call) => call.body)).toEqual([
    { group_id: 'g1', name: 'Gaujas līkumi un krasti', description: 'Sunday rides, steady pace.' },
  ])
  expect(
    server.calls.filter((call) => call.fn === 'set_group_photo').map((call) => call.body),
  ).toEqual([{ group_id: 'g1', path: name }])
})

test('taking the photo down deletes the file; only the owner edits', async ({ page }) => {
  await start(page)
  const path = `${RIDER.id}/g1/1766000000000.webp`
  const server = await mockGroupsServer(page, {
    groups: [OWNED({ open_requests: 0, photo_path: path })],
    members: { g1: members() },
  })
  server.photos.set(path, { bytes: Buffer.from('RIFF'), contentType: 'image/webp' })
  await mockGroupPhotos(page, server)
  await page.goto('/groups/g1/edit')
  await button(page, 'Remove photo').click()
  await button(page, 'Save').click()
  await expect(page).toHaveURL('/groups/g1')
  expect(server.photos.has(path)).toBe(false)
  expect(
    server.calls.filter((call) => call.fn === 'set_group_photo').map((call) => call.body),
  ).toEqual([{ group_id: 'g1', path: null }])

  server.groups[0].my_role = 'admin'
  await page.goto('/groups/g1/edit')
  await expect(
    page.getByText("Only the group's owner can change its name, description and photo."),
  ).toBeVisible()
  await expect(button(page, 'Save')).toHaveCount(0)
})

test('the owner reads why a moderator changed the group, and asks once for a review', async ({
  page,
}) => {
  await start(page)
  const server = await mockGroupsServer(page, {
    groups: [OWNED({ open_requests: 0 })],
    members: { g1: members() },
    resets: {
      g1: [
        {
          id: 'z1',
          part: 'name',
          reason: 'Insults in the name',
          created_at: '2026-12-18T12:00:00Z',
          review_asked_at: null,
          review_answer: null,
        },
      ],
    },
  })
  await page.goto('/groups/g1')
  const card = page.getByRole('region', { name: "A moderator changed the group's name" })
  await expect(card).toContainText('Why: Insults in the name')
  await card.getByRole('button', { name: 'Ask for a review' }).click()
  await sheet(page).getByLabel('Why it should be put back (optional)').fill('It is a band name')
  await sheet(page).getByRole('button', { name: 'Send' }).click()
  await expect(toastRegion(page)).toContainText('Sent. A moderator will look again.')
  await expect(card).toContainText('You asked for a review.')
  expect(
    server.calls.filter((call) => call.fn === 'ask_group_reset_review').map((call) => call.body),
  ).toEqual([{ reset: 'z1', note: 'It is a band name' }])
})

for (const lang of LANGUAGE_CODES) {
  test(`owners' and admins' screens fit a phone (${lang})`, async ({ page }, testInfo) => {
    await start(page, lang)
    await mockGroupsServer(page, { groups: [OWNED()], members: { g1: members() } })
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`), fullPage: true })
      await expectSosOnScreen(page)
    }
    await page.goto('/groups/g1')
    await expect(
      page.getByRole('region', { name: text(lang, 'groups.page.members') }),
    ).toBeVisible()
    await fits('owner-page')
    await page
      .getByRole('button', {
        name: text(lang, 'groups.admin.manageLabel').replace('{{name}}', ELINA.display_name),
      })
      .click()
    await expect(sheet(page)).toBeVisible()
    await fits('member-sheet')
    await sheet(page)
      .getByRole('button', { name: text(lang, 'groups.admin.ban') })
      .click()
    await fits('ban')
    await page.goto('/groups/g1')
    await page.getByRole('button', { name: text(lang, 'groups.admin.inviteFriends') }).click()
    await expect(
      sheet(page).getByRole('button', { name: text(lang, 'groups.admin.invite') }),
    ).toBeVisible()
    await fits('invite-sheet')
    await page.goto('/groups/g1')
    await page.getByRole('button', { name: text(lang, 'groups.admin.modeChange') }).click()
    await sheet(page).getByText(text(lang, 'groups.modes.anyone'), { exact: true }).click()
    await fits('mode-sheet')
    await page.goto('/groups/g1/edit')
    await expect(page.getByRole('heading', { name: text(lang, 'groups.edit.title') })).toBeVisible()
    await fits('edit')
  })
}
