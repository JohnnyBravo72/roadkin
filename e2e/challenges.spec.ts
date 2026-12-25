import { expect, test, type Page } from '@playwright/test'
import { mockCheckinServer } from './checkinsMock'
import { challengeRow, mockChallengesServer, type ChallengeRow } from './challengesMock'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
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
import { BRUNO, ELINA, mockKinServer } from './kinMock'
import { fakeOpenFreeMap } from './openFreeMapMock'
import { mockProfileServer } from './profileMock'
import { coastQuest, mockQuestsServer } from './questsMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * Friend challenges (M11 task 2, RK-151–153): Quest › Challenges with invitations, those going on
 * and ended ones; accepting, leaving, Ride it together; challenging friends from a quest. Who may
 * be challenged and what members see are the database's rules (friend_challenges.test.sql).
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const friend = (rider: typeof ELINA) => ({
  rider_id: rider.id,
  display_name: rider.display_name,
  avatar_path: null,
  bike_model: rider.bike_model,
  kin_since: '2026-12-01T10:00:00Z',
})

const INVITE = challengeRow('ch-invite', { my_status: 'invited' })
const GOING = challengeRow('ch-going', {
  creator_name: 'Elīna',
  members: [
    {
      rider_id: RIDER.id,
      display_name: 'Anna Ozola',
      avatar_path: null,
      done: 1,
      completed: false,
      me: true,
    },
    {
      rider_id: BRUNO.id,
      display_name: 'Bruno Kalniņš',
      avatar_path: null,
      done: 3,
      completed: true,
      me: false,
    },
    {
      rider_id: ELINA.id,
      display_name: 'Elīna',
      avatar_path: null,
      done: 2,
      completed: false,
      me: false,
    },
  ],
})
const ENDED = challengeRow('ch-ended', {
  mine: true,
  creator_name: 'Anna Ozola',
  status: 'closed',
  ends_at: '2026-12-10T10:00:00Z',
  quest_title: { en: 'Old town', lv: 'Vecrīga' },
})

async function start(page: Page, rows: ChallengeRow[], lang = 'en', friends = [ELINA, BRUNO]) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Anna Ozola' })
  await mockKinServer(page, { kin: friends.map(friend) })
  const server = await mockChallengesServer(page, rows)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
  await startInLanguage(page, lang)
  await startSignedIn(page)
  return server
}

const card = (page: Page, name: string) => page.locator('.challenge-card').filter({ hasText: name })

test('Challenges lists invitations first; accepting says it shares progress', async ({ page }) => {
  const errors = collectErrors(page)
  const server = await start(page, [INVITE, GOING, ENDED])
  await page.goto('/quest')
  await page.getByRole('link', { name: /^Challenges/ }).click()
  await expect(page).toHaveURL(/\/quest\/challenges$/)
  await expect(page.locator('.challenge-group > h2')).toHaveText([
    'Invitations',
    'Going on',
    'Ended',
  ])

  const invite = page.locator('.challenge-card').first()
  await expect(invite).toContainText('Bruno Kalniņš challenges you')
  await expect(invite).toContainText('+50 points for finishing in time')
  await expect(invite).toContainText(
    "Accepting shows how far you are on this quest to the challenge's riders.",
  )
  await expect(invite.locator('.challenge-members')).toHaveCount(0)
  await invite.getByRole('button', { name: 'Accept' }).click()
  await expect(page.getByText("You're in.")).toBeVisible()
  expect(server.calls.filter((c) => c.fn === 'answer_challenge')).toEqual([
    { fn: 'answer_challenge', body: { challenge: 'ch-invite', accept: true } },
  ])
  expect(errors).toEqual([])
})

test('a challenge going on shows each member alphabetically, never by time', async ({ page }) => {
  const server = await start(page, [GOING, ENDED])
  await page.goto('/quest/challenges')
  const going = card(page, 'Elīna challenges you')
  const members = going.locator('.challenge-members li')
  await expect(members).toHaveText([
    /^You\s*1 of 3 checkpoints$/,
    /^Bruno Kalniņš\s*Done in time$/,
    /^Elīna\s*2 of 3 checkpoints$/,
  ])
  await expect(going.getByRole('link', { name: 'Ride it together' })).toHaveAttribute(
    'href',
    '/ride/new?destination=Lighthouses%20of%20the%20gulf',
  )
  await expect(going.getByRole('button', { name: 'Report this challenge' })).toBeVisible()

  // An ended one of the rider's own: no actions, nothing to report.
  const ended = card(page, 'Old town')
  await expect(ended).toContainText('Your challenge')
  await expect(ended).toContainText('Ended 10 December')
  await expect(ended.getByRole('button')).toHaveCount(0)

  await going.getByRole('button', { name: 'Leave' }).click()
  await going.getByRole('button', { name: 'Tap again to leave' }).click()
  await expect(card(page, 'Elīna challenges you')).toHaveCount(0)
  expect(server.calls.some((c) => c.fn === 'leave_challenge')).toBe(true)
})

test('from a quest, a rider challenges friends with a deadline', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await fakeOpenFreeMap(context)
  const server = await start(page, [])
  await mockQuestsServer(page, [coastQuest()])
  await mockCheckinServer(page, { checkpoints: ['cp-1', 'cp-2', 'cp-3'] })
  await page.goto('/quests/q-coast')
  await page.getByRole('link', { name: 'Challenge friends' }).click()
  await expect(page).toHaveURL(/\/quests\/q-coast\/challenge$/)
  await expect(page.getByText('Up to 10 friends')).toBeVisible()

  await page.getByRole('button', { name: 'Challenge 0 friends' }).click()
  await expect(page.getByRole('alert')).toHaveText('Pick at least one friend.')
  await page.getByLabel('Elīna').check()
  await page.getByRole('button', { name: '14 days' }).click()
  server.refuse = 'challenge.daily_limit'
  await page.getByRole('button', { name: 'Challenge 1 friend' }).click()
  await expect(page.getByRole('alert')).toHaveText("That's 5 challenges today. Try again tomorrow.")
  server.refuse = null
  await page.getByRole('button', { name: 'Challenge 1 friend' }).click()
  await expect(page.getByText('Challenge sent.')).toBeVisible()
  await expect(page).toHaveURL(/\/quest\/challenges$/)
  await expect(card(page, 'Your challenge')).toBeVisible()
  expect(server.calls.filter((c) => c.fn === 'create_challenge').at(-1)?.body).toEqual({
    quest: 'q-coast',
    friends: [ELINA.id],
    days: 14,
  })
})

test('without friends, it says a challenge is for friends', async ({ page }) => {
  await start(page, [], 'en', [])
  await page.goto('/quests/q-coast/challenge')
  await expect(page.getByText('A challenge is for friends: add some first.')).toBeVisible()
  await page.getByRole('button', { name: 'Find friends' }).click()
  await expect(page).toHaveURL(/\/friends\?tab=find$/)
})

for (const lang of LANGUAGE_CODES) {
  test(`challenges fit a phone (${lang})`, async ({ page }, testInfo) => {
    await start(page, [INVITE, GOING, ENDED], lang)
    const fits = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await expectNoHorizontalOverflow(page)
      await expectWordsFit(page)
      await expectTouchTargets(page)
      await page.screenshot({ path: testInfo.outputPath(`${name}-${lang}.png`), fullPage: true })
      await expectSosOnScreen(page)
    }
    await page.goto('/quest/challenges')
    await expect(
      page.getByRole('heading', { name: text(lang, 'challenges.title'), exact: true }),
    ).toBeVisible()
    await expect(page.locator('.challenge-card')).toHaveCount(3)
    await fits('challenges')
    await page.goto('/quests/q-coast/challenge')
    await expect(page.locator('.challenge-friends input')).toHaveCount(2)
    await fits('challenge-friends')
  })
}
