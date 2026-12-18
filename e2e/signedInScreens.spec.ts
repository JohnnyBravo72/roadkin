import { expect, test, type Page } from '@playwright/test'
import { expectScanning, mockCamera, refuseCamera } from './fakeCamera'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectNothingBehindTabBar,
  expectNoHorizontalOverflow,
  expectSosOnScreen,
  expectTabLabelsFit,
  expectTouchTargets,
  expectUnboundedOnlyLarge,
  expectWordsFit,
  LANGUAGE_CODES,
  openSosByHolding,
  startInLanguage,
  text,
} from './helpers'
import {
  ANDRIS,
  ANDRIS_CODE,
  BRUNO,
  ELINA,
  kinRow,
  LAURA,
  mockKinServer,
  OSKARS,
  type KinSeed,
} from './kinMock'
import { bike, isoDay, mockGarageServer, serviceItem } from './garageMock'
import { inboxRow, mockInboxServer } from './inboxMock'
import { contactRow, mockContactsServer } from './contactsMock'
import { mockProfileServer } from './profileMock'
import { memberRow, mockRideOutServer, rideRow } from './rideOutMock'
import { mockRidingServer, ridingRow } from './ridingMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'

/**
 * The signed-in screens at 390×844 in every language (screens.spec.ts covers what a guest sees):
 * no sideways scroll, every word of headings and buttons whole, 44 px touch targets, tab labels
 * that fit, also before the web fonts load. Russian runs about a quarter longer than English.
 * A fake Supabase answers: nothing reaches the real project.
 */
test.use({ storageState: { cookies: [], origins: [] }, reducedMotion: 'reduce' })

const h1 = (page: Page) => page.getByRole('heading', { level: 1 })

/** A friend, a request each way (the sent one declined: it looks open), a rider blocked. */
const KIN_SEED: KinSeed = {
  kin: [kinRow(ELINA)],
  requests: [
    { sender: BRUNO.id, recipient: RIDER.id, status: 'pending', sent_at: '2026-12-06T10:00:00Z' },
    { sender: RIDER.id, recipient: LAURA.id, status: 'declined', sent_at: '2026-12-05T10:00:00Z' },
  ],
  blocked: [{ rider: OSKARS, blocked_at: '2026-12-04T10:00:00Z' }],
}

/** The main bike, with an oil change coming up soon (Home's Garage card), and a second bike. */
async function mockGarage(page: Page) {
  const main = bike('Africa Twin', {
    manufacturer: 'Honda',
    type: 'adventure',
    cc: 1084,
    is_main: true,
  })
  await mockGarageServer(page, {
    bikes: [
      main,
      bike('MT-07', { manufacturer: 'Yamaha', type: 'naked', created_at: '2026-12-01T10:00:00Z' }),
    ],
    readings: [{ bike_id: main.id, km: 15600, read_at: new Date().toISOString() }],
    items: [
      serviceItem(main.id, 'oil', {
        last_done_km: 10000,
        last_done_on: isoDay(new Date(Date.now() - 200 * 86_400_000)),
        interval_km: 6000,
        interval_months: 12,
      }),
    ],
  })
}

/** Laura's ride for everyone, near the rider: in the feed, and a ride's page. */
const SIGULDA = rideRow('Sigulda', {
  leader_id: LAURA.id,
  leader_name: LAURA.display_name,
  leader_bike_model: null,
  visibility: 'everyone',
  my_role: null,
  rider_count: 3,
  distance_km: 12,
  learners_welcome: true,
  note: 'Coffee at Gūtmaņala, back by sunset.',
  departs_at: new Date(Date.now() + 3 * 86_400_000).toISOString(),
})

const DAY = 86_400_000

/** Two unread entries, two read ones; the ride the rider was taken off can't be opened. */
async function mockInbox(page: Page) {
  await mockInboxServer(page, [
    inboxRow('friend_request', { rider_id: BRUNO.id, display_name: BRUNO.display_name }),
    inboxRow('ride_removed', { destination_name: 'Kuldīgas rumba' }),
    inboxRow('ride_plan_changed', {
      ride_out_id: TALSI.id,
      destination_name: 'Talsi',
      read_at: new Date().toISOString(),
      created_at: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    }),
    inboxRow('friend_accepted', {
      rider_id: ELINA.id,
      display_name: ELINA.display_name,
      read_at: new Date().toISOString(),
      created_at: new Date(Date.now() - 2 * DAY).toISOString(),
    }),
  ])
}

/**
 * The rider's long ride, after a change of time: Elīna has seen it, Andris not yet, Bruno asks
 * to join (the leader's view, M5 task 4).
 */
const NORDKAPP = rideRow('Nordkapp', {
  kind: 'long',
  departs_at: new Date(Date.now() + 9 * DAY).toISOString(),
  returns_at: new Date(Date.now() + 19 * DAY).toISOString(),
  learners_welcome: true,
  rider_count: 3,
  plan_changed_at: new Date(Date.now() - 3_600_000).toISOString(),
})

/** Elīna's ride the rider joined, whose meeting point she has moved since. */
const TALSI = rideRow('Talsi', {
  leader_id: ELINA.id,
  leader_name: ELINA.display_name,
  leader_bike_model: 'BMW R 1250 GS',
  my_role: 'joined',
  rider_count: 2,
  departs_at: new Date(Date.now() + 4 * DAY).toISOString(),
  meeting_name: 'Kemeri station car park',
  plan_changed_at: new Date(Date.now() - 3_600_000).toISOString(),
  my_plan_confirmed_at: null,
})

/**
 * The rider's ride-outs: a long one they lead, one they asked to join, one they joined, one to
 * ride again; and Laura's ride, with Bruno on it.
 */
async function mockRides(page: Page) {
  const day = DAY
  await mockRideOutServer(page, {
    members: {
      [SIGULDA.id]: [memberRow(BRUNO, { bike_model: 'Yamaha MT-07' })],
      [NORDKAPP.id]: [
        memberRow(ELINA, { bike_model: 'BMW R 1250 GS' }),
        memberRow(ANDRIS, { plan_confirmed_at: null }),
        memberRow(BRUNO, { status: 'requested', plan_confirmed_at: null }),
      ],
    },
    rides: [
      { ...SIGULDA },
      { ...NORDKAPP },
      { ...TALSI },
      rideRow('Cēsis pils', {
        leader_id: ELINA.id,
        leader_name: ELINA.display_name,
        leader_bike_model: 'BMW R 1250 GS',
        my_role: 'requested',
        departs_at: new Date(Date.now() + 2 * day).toISOString(),
        returns_at: new Date(Date.now() + 2 * day + 6 * 3_600_000).toISOString(),
      }),
      rideRow('Kuldīgas rumba', { departs_at: new Date(Date.now() - 5 * day).toISOString() }),
    ],
  })
}

/** Each state: how to get there, and what shows once it has loaded. */
const STATES: Array<{ name: string; open: (page: Page, lang: string) => Promise<void> }> = [
  {
    name: 'Home',
    open: async (page, lang) => {
      await page.goto('/')
      await expect(page.getByRole('link', { name: text(lang, 'settings.title') })).toBeVisible()
      await expect(page.getByText(text(lang, 'garage.service.status.soon'))).toBeVisible()
    },
  },
  {
    name: 'Inbox',
    open: async (page, lang) => {
      await page.goto('/inbox')
      await expect(page.getByRole('button', { name: text(lang, 'inbox.markAll') })).toBeVisible()
    },
  },
  {
    name: 'Home, riding',
    open: async (page, lang) => {
      await mockRidingServer(page, ridingRow())
      await page.goto('/')
      await expect(page.locator('html[data-riding]')).toHaveCount(1)
      await expect(page.getByText(text(lang, 'garage.service.status.soon'))).toBeVisible()
    },
  },
  {
    name: 'Ride, riding',
    open: async (page, lang) => {
      await mockRidingServer(page, ridingRow({ destination_name: 'Kuldīgas rumba' }))
      await page.goto('/ride')
      await expect(page.getByRole('button', { name: text(lang, 'riding.end') })).toBeVisible()
    },
  },
  {
    name: 'Riding is over',
    open: async (page, lang) => {
      // The tours go on without riding mode.
      await mockRidingServer(page, null)
      await page.goto('/ride')
      await expect(page.getByRole('button', { name: text(lang, 'riding.start') })).toBeVisible()
    },
  },
  {
    name: 'Account and profile',
    open: async (page) => {
      await page.goto('/settings/account')
      await expect(page.getByText(RIDER.email)).toBeVisible()
      await expect(page.getByText('@rider_k7qm4x')).toBeVisible()
    },
  },
  {
    name: 'Edit profile',
    open: async (page) => {
      await page.goto('/settings/profile')
      await expect(page.locator('input[value="Mārtiņš Ozols"]')).toBeVisible()
    },
  },
  {
    name: 'Password: code sent',
    open: async (page, lang) => {
      await page.goto('/settings/password')
      await page.getByRole('button', { name: text(lang, 'settings.password.send') }).click()
      await expect(
        page.getByRole('button', { name: text(lang, 'settings.password.save') }),
      ).toBeVisible()
    },
  },
  {
    name: 'Delete account',
    open: async (page, lang) => {
      await page.goto('/settings/delete-account')
      await expect(page.getByText(text(lang, 'deleteAccount.final'))).toBeVisible()
    },
  },
  {
    name: 'SOS and emergency',
    open: async (page, lang) => {
      await page.goto('/settings/sos')
      await expect(
        page.getByRole('link', { name: text(lang, 'settings.sos.medical.title') }),
      ).toBeVisible()
    },
  },
  {
    name: 'Emergency contacts',
    open: async (page) => {
      await mockContactsServer(page, [
        contactRow('Mamma'),
        contactRow('Aleksandrs Konstantinovs', {
          phone: '+37126000002',
          token: 'BCDEFGHJKMNPQRTV',
          notice_opened_at: '2026-12-17T10:00:00Z',
        }),
        contactRow('Ilga', { phone: null, opted_out_at: '2026-12-17T10:00:00Z' }),
      ])
      await page.goto('/settings/sos/contacts')
      await expect(page.getByText('+371 26 000 002')).toBeVisible()
    },
  },
  {
    name: 'Emergency contacts, adding one',
    open: async (page, lang) => {
      await page.goto('/settings/sos/contacts')
      await page.getByRole('button', { name: text(lang, 'contacts.add') }).click()
      await expect(page.getByLabel(text(lang, 'contacts.phone'))).toBeVisible()
    },
  },
  {
    name: 'Medical information',
    open: async (page, lang) => {
      await page.goto('/settings/sos/medical')
      await page.getByRole('button', { name: 'A+', exact: true }).click()
      await page.getByRole('button', { name: text(lang, 'settings.sos.medical.save') }).click()
      await expect(
        page.getByRole('button', { name: text(lang, 'settings.sos.medical.remove') }),
      ).toBeVisible()
    },
  },
  {
    name: 'SOS sheet, Something else',
    open: async (page, lang) => {
      await page.goto('/')
      await page.evaluate(() =>
        localStorage.setItem(
          'roadkin.medical',
          JSON.stringify({ bloodType: 'A+', notes: 'Penicillin' }),
        ),
      )
      await openSosByHolding(page, page.locator('button.sos'))
      await page.getByRole('button', { name: text(lang, 'sos.what.other'), exact: true }).click()
      await expect(page.getByText(text(lang, 'sos.hurt.question'))).toBeVisible()
    },
  },
  {
    name: 'Notifications',
    open: async (page, lang) => {
      await page.goto('/settings/notifications')
      await expect(
        page.getByRole('switch', { name: text(lang, 'settings.notifications.rideOuts') }),
      ).toBeChecked()
    },
  },
  {
    name: 'Privacy',
    open: async (page, lang) => {
      await page.goto('/settings/privacy')
      await expect(
        page.getByRole('link', { name: new RegExp(text(lang, 'settings.privacy.find')) }),
      ).toBeVisible()
    },
  },
  {
    name: 'Privacy: My bikes',
    open: async (page, lang) => {
      await page.goto('/settings/privacy/bikes')
      await expect(
        page.getByRole('radio', {
          name: new RegExp(text(lang, 'settings.privacy.bikesBy.nobody.label')),
        }),
      ).toBeChecked()
    },
  },
  {
    name: 'Privacy: Who can find me',
    open: async (page, lang) => {
      await page.goto('/settings/privacy/find')
      await expect(
        page.getByRole('radio', {
          name: new RegExp(text(lang, 'settings.privacy.findBy.link.label')),
        }),
      ).toBeChecked()
    },
  },
  {
    name: 'Friends: My friends',
    open: async (page) => {
      await page.goto('/friends')
      await expect(page.getByRole('listitem').filter({ hasText: 'Elīna' })).toBeVisible()
    },
  },
  {
    name: 'Friends: Requests',
    open: async (page) => {
      await page.goto('/friends?tab=requests')
      // Bruno asks; Laura has the rider's request (declined, so to the rider it looks open).
      await expect(page.getByRole('listitem').filter({ hasText: BRUNO.display_name })).toBeVisible()
      await expect(page.getByRole('listitem').filter({ hasText: LAURA.display_name })).toBeVisible()
    },
  },
  {
    name: 'Friends: Requests, Withdraw tapped once',
    open: async (page, lang) => {
      await page.goto('/friends?tab=requests')
      const laura = page.getByRole('listitem').filter({ hasText: LAURA.display_name })
      await laura.getByText(text(lang, 'kin.requests.withdraw'), { exact: true }).click()
      await expect(laura.getByText(text(lang, 'kin.requests.withdrawConfirm'))).toBeVisible()
    },
  },
  {
    name: 'A rider: Withdraw tapped once',
    open: async (page, lang) => {
      await page.goto(`/friends/${LAURA.id}`)
      await page
        .getByRole('button', { name: text(lang, 'kin.rider.withdraw'), exact: true })
        .click()
      await expect(
        page.getByRole('button', { name: text(lang, 'kin.rider.withdrawConfirm'), exact: true }),
      ).toBeVisible()
    },
  },
  {
    name: 'Friends: Find, with a rider found',
    open: async (page) => {
      await page.goto('/friends?tab=find')
      await page.getByRole('searchbox').fill('bru')
      await page.getByRole('searchbox').press('Enter')
      await expect(page.getByRole('link', { name: new RegExp(BRUNO.display_name) })).toBeVisible()
    },
  },
  {
    name: 'Friends: a new invite',
    open: async (page, lang) => {
      await page.goto('/friends?tab=find')
      await page.getByRole('button', { name: text(lang, 'kin.invite.create') }).click()
      await expect(page.getByText('H4RV-9NQT')).toBeVisible()
    },
  },
  {
    name: 'Friends: My QR',
    open: async (page, lang) => {
      await page.goto('/friends/qr')
      await expect(page.getByRole('img', { name: text(lang, 'kin.qr.label') })).toBeVisible()
    },
  },
  {
    name: 'Friends: My QR, Reset?',
    open: async (page, lang) => {
      await page.goto('/friends/qr')
      await page.getByRole('button', { name: text(lang, 'kin.qr.reset'), exact: true }).click()
      await expect(page.locator('.sheet')).toHaveClass(/is-open/)
      await expect(
        page.getByRole('button', { name: text(lang, 'kin.qr.resetConfirm'), exact: true }),
      ).toBeVisible()
    },
  },
  {
    name: 'Friends: Scan',
    open: async (page) => {
      await page.goto('/friends/scan')
      await expectScanning(page)
    },
  },
  {
    name: 'Friends: Scan, camera blocked',
    open: async (page, lang) => {
      await page.goto('/friends')
      await refuseCamera(page, 'NotAllowedError')
      await page.getByRole('link', { name: text(lang, 'kin.scan.open'), exact: true }).click()
      await expect(page.getByRole('alert')).toHaveText(text(lang, 'kin.scan.problem.denied'))
    },
  },
  {
    name: "Friends: a rider's link that leads nowhere",
    open: async (page, lang) => {
      // From another page, so that it opens anew (only the part after # differs otherwise).
      await page.goto('/friends')
      await page.goto('/#rider=ZZZZZZZZZZZZZZZZ')
      await expect(h1(page)).toHaveText(text(lang, 'kin.rider.unavailable'))
    },
  },
  {
    name: 'A rider: Report',
    open: async (page, lang) => {
      await page.goto(`/friends/${BRUNO.id}`)
      await page
        .getByRole('button', {
          name: text(lang, 'report.rider').replace('{{name}}', BRUNO.display_name),
        })
        .click()
      await page.getByRole('radio', { name: text(lang, 'report.reasons.harassment') }).click()
      await expect(page.getByRole('button', { name: text(lang, 'report.send') })).toBeEnabled()
    },
  },
  {
    name: 'A rider who asked',
    open: async (page, lang) => {
      await page.goto(`/friends/${BRUNO.id}`)
      await expect(
        page.getByRole('button', { name: text(lang, 'kin.rider.block'), exact: true }),
      ).toBeVisible()
    },
  },
  {
    name: 'A rider: Block?',
    open: async (page, lang) => {
      await page.goto(`/friends/${LAURA.id}`)
      await page.getByRole('button', { name: text(lang, 'kin.rider.block'), exact: true }).click()
      await expect(page.locator('.sheet')).toHaveClass(/is-open/)
      await expect(
        page.getByRole('button', { name: text(lang, 'kin.rider.blockConfirm'), exact: true }),
      ).toBeVisible()
    },
  },
  {
    name: 'Privacy: Blocked riders',
    open: async (page) => {
      await page.goto('/settings/privacy/blocked')
      await expect(
        page.getByRole('listitem').filter({ hasText: OSKARS.display_name }),
      ).toBeVisible()
    },
  },
  {
    name: 'Friends: an invite to answer',
    open: async (page) => {
      await page.goto(`/#kin=${ANDRIS_CODE}`)
      await expect(page.getByRole('heading', { level: 2, name: /Andris Ozols/ })).toBeVisible()
      await expect(page.getByText(ANDRIS.bike_model!)).toBeVisible()
    },
  },
  {
    name: 'Ride',
    open: async (page, lang) => {
      await page.goto('/ride')
      await expect(page.getByRole('article').filter({ hasText: 'Nordkapp' })).toBeVisible()
      await expect(
        page.getByRole('heading', { level: 2, name: text(lang, 'rideOut.hub.again') }),
      ).toBeVisible()
    },
  },
  {
    name: 'Ride: ride-outs near you',
    open: async (page, lang) => {
      await page.goto('/ride')
      // An area picked on the map before, kept on the phone.
      await page.evaluate(
        (rider) =>
          localStorage.setItem(
            'roadkin.rideArea',
            JSON.stringify({ rider, lat: 56.95, lng: 24.11 }),
          ),
        RIDER.id,
      )
      await page.reload()
      await expect(page.getByText(text(lang, 'rideOut.near.fromArea'))).toBeVisible()
      await expect(page.getByRole('article').filter({ hasText: 'Sigulda' })).toBeVisible()
    },
  },
  {
    name: 'Ride: a ride-out',
    open: async (page, lang) => {
      await page.goto(`/ride/${SIGULDA.id}`)
      await expect(h1(page)).toHaveText('Sigulda')
      await expect(page.getByText(BRUNO.display_name)).toBeVisible()
      await expect(page.getByRole('button', { name: text(lang, 'rideOut.page.ask') })).toBeEnabled()
    },
  },
  {
    name: 'Ride: your own ride-out, with a request and a change not seen by all',
    open: async (page, lang) => {
      await page.goto(`/ride/${NORDKAPP.id}`)
      await expect(h1(page)).toHaveText('Nordkapp')
      await expect(page.getByText(text(lang, 'rideOut.lead.youLead'))).toBeVisible()
      await expect(page.getByText(text(lang, 'rideOut.plan.notSeen'))).toBeVisible()
      await expect(
        page.getByRole('button', { name: text(lang, 'rideOut.requests.accept') }),
      ).toBeVisible()
      await expect(
        page.getByRole('link', { name: text(lang, 'rideOut.meeting.directions') }),
      ).toBeVisible()
    },
  },
  {
    name: 'Ride: your own ride-out, Cancel tapped once',
    open: async (page, lang) => {
      await page.goto(`/ride/${NORDKAPP.id}`)
      await page.getByRole('button', { name: text(lang, 'rideOut.lead.cancel') }).click()
      await expect(
        page.getByRole('button', { name: text(lang, 'rideOut.lead.cancelConfirm') }),
      ).toBeVisible()
      await expect(page.getByText(text(lang, 'rideOut.lead.cancelWhat'))).toBeVisible()
    },
  },
  {
    name: 'Ride: your own ride-out, Decline tapped once',
    open: async (page, lang) => {
      await page.goto(`/ride/${NORDKAPP.id}`)
      await page
        .getByRole('button', {
          name: text(lang, 'rideOut.requests.declineLabel').replace('{{name}}', BRUNO.display_name),
        })
        .click()
      await expect(
        page.getByRole('button', { name: text(lang, 'rideOut.requests.declineConfirm') }),
      ).toBeVisible()
    },
  },
  {
    name: 'Ride: a ride-out you joined, its plan changed',
    open: async (page, lang) => {
      await page.goto(`/ride/${TALSI.id}`)
      await expect(h1(page)).toHaveText('Talsi')
      await expect(
        page.getByRole('heading', { level: 2, name: text(lang, 'rideOut.plan.changed') }),
      ).toBeVisible()
      await expect(
        page.getByRole('button', { name: text(lang, 'rideOut.plan.gotIt') }),
      ).toBeVisible()
    },
  },
  {
    name: 'Ride: Edit ride-out',
    open: async (page, lang) => {
      await page.goto(`/ride/${NORDKAPP.id}/edit`)
      await expect(h1(page)).toHaveText(text(lang, 'rideOut.edit.title'))
      await expect(page.locator('input').first()).toBeVisible()
      await expect(page.getByLabel(text(lang, 'rideOut.form.startTown'))).toBeVisible()
      await expect(
        page.getByRole('button', { name: text(lang, 'rideOut.edit.save') }),
      ).toBeVisible()
    },
  },
  {
    name: 'Ride: Move meeting point',
    open: async (page, lang) => {
      await page.goto(`/ride/${NORDKAPP.id}/meeting`)
      await expect(h1(page)).toHaveText(text(lang, 'rideOut.meeting.moveTitle'))
      await expect(
        page.getByRole('button', { name: text(lang, 'rideOut.meeting.save') }),
      ).toBeVisible()
    },
  },
  {
    name: 'Ride: a new long ride-out',
    open: async (page, lang) => {
      await page.goto('/ride/new?kind=long')
      await expect(h1(page)).toHaveText(text(lang, 'rideOut.form.newTitle'))
      await expect(page.getByText(text(lang, 'rideOut.form.bike'))).toBeVisible()
    },
  },
  {
    name: 'Ride: Which bike today?',
    open: async (page, lang) => {
      await page.goto('/ride/new')
      await page.getByRole('button', { name: text(lang, 'rideOut.form.changeBikeLabel') }).click()
      await expect(page.locator('.sheet')).toHaveClass(/is-open/)
      await expect(
        page.getByRole('dialog', { name: text(lang, 'rideOut.bike.title') }),
      ).toBeVisible()
    },
  },
]

/** For the tests that visit every state in one go: five seconds each, so the limit grows with them. */
const TOUR_MS = STATES.length * 5_000

for (const lang of LANGUAGE_CODES) {
  test.describe(`signed-in screens at 390×844 (${lang})`, () => {
    test.beforeEach(async ({ page }) => {
      await mockSupabaseAuth(page)
      await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
      await mockKinServer(page, KIN_SEED)
      await mockGarage(page)
      await mockRides(page)
      await mockInbox(page)
      await mockCamera(page)
      await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
      await startInLanguage(page, lang)
      await startSignedIn(page)
    })

    for (const state of STATES) {
      test(`${state.name}: no console errors, words fit, 44 px touch targets`, async ({ page }) => {
        const errors = collectErrors(page)
        await state.open(page, lang)
        await expect(page.locator('html')).toHaveAttribute('lang', lang)
        await expect(h1(page)).toBeVisible()
        // Measure the final layout: text reflows when the web fonts arrive.
        await page.evaluate(() => document.fonts.ready)

        await expectNoHorizontalOverflow(page)
        await expectWordsFit(page)
        await expectTouchTargets(page)
        await expectTabLabelsFit(page)
        await expectUnboundedOnlyLarge(page)
        await expectSosOnScreen(page)
        expect(errors).toEqual([])
      })
    }

    test('screenshots for review (test-results)', async ({ page }, testInfo) => {
      test.skip(lang === 'en', 'the English screens are the design reference')
      test.setTimeout(TOUR_MS)
      for (const [index, state] of STATES.entries()) {
        await state.open(page, lang)
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({
          path: testInfo.outputPath(`${index + 1}-${state.name.replace(/\W+/g, '-')}-${lang}.png`),
          fullPage: true,
          animations: 'disabled',
        })
      }
    })

    test('nothing scrolls sideways before the web fonts load', async ({ page }) => {
      test.setTimeout(TOUR_MS)
      // Fallback fonts are wider: simulate a slow or failed font load.
      await page.route('**/*.woff2', (route) => route.abort())
      for (const state of STATES) {
        await state.open(page, lang)
        await expect(h1(page)).toBeVisible()
        await expectNoHorizontalOverflow(page)
      }
    })
  })
}

for (const lang of LANGUAGE_CODES) {
  test.describe(`signed-in screens on a short phone, 375×667 (${lang})`, () => {
    test.use({ viewport: { width: 375, height: 667 } })
    test.beforeEach(async ({ page }) => {
      await mockSupabaseAuth(page)
      await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
      await mockKinServer(page, KIN_SEED)
      await mockGarage(page)
      await mockRides(page)
      await mockInbox(page)
      await mockCamera(page)
      await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
      await startInLanguage(page, lang)
      await startSignedIn(page)
    })

    test('nothing hides behind the tab bar: focused controls and the last one scroll clear of it', async ({
      page,
    }) => {
      test.setTimeout(TOUR_MS)
      for (const state of STATES) {
        await state.open(page, lang)
        await expect(h1(page)).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        await expectNothingBehindTabBar(page)
      }
    })

    test('the SOS pill stays whole on screen in every state and sheet', async ({ page }) => {
      test.setTimeout(TOUR_MS)
      for (const state of STATES) {
        await state.open(page, lang)
        await expect(h1(page)).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        await expectSosOnScreen(page)
      }
    })
  })
}
