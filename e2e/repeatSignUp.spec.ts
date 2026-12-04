import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  startInLanguage,
  toastRegion,
} from './helpers'
import { mockProfileServer } from './profileMock'
import { authError, mockSupabaseAuth, RIDER, type Answer, type AuthMock } from './supabaseMock'

/**
 * Finishing an abandoned sign-up (RK-154), against a fake Supabase that answers like Supabase
 * Auth v2.199 (docs/ARCHITECTURE.md §6): a repeated sign-up of an address never confirmed sends
 * a new code for the same account but keeps the first password; within a minute of the last
 * code it refuses with the seconds left. A confirmed address gets a made-up "new" account.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const title = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const passwordField = (page: Page, name: string) => page.getByLabel(name, { exact: true })
const countdown = (page: Page) => page.getByRole('button', { name: /New code in \d+ s/ })

const DAY_MS = 24 * 60 * 60 * 1000

/** The account from the abandoned sign-up: made days ago, its newest code sent just now. */
function unconfirmedAccount(): Answer {
  const now = Date.now()
  return {
    status: 200,
    body: {
      id: RIDER.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: RIDER.email,
      email_confirmed_at: null,
      confirmation_sent_at: new Date(now).toISOString(),
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      identities: [{ provider: 'email', user_id: RIDER.id, identity_id: RIDER.id }],
      created_at: new Date(now - 3 * DAY_MS).toISOString(),
      updated_at: new Date(now).toISOString(),
    },
  }
}

/** Supabase's made-up answer for a confirmed address: looks new, and no email goes out. */
function madeUpAccount(): Answer {
  const at = new Date().toISOString()
  return {
    status: 200,
    body: {
      id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
      aud: 'authenticated',
      role: '',
      email: RIDER.email,
      confirmation_sent_at: at,
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      identities: [],
      created_at: at,
      updated_at: at,
    },
  }
}

/** This address had a code less than a minute ago. */
const waitAnswer = (seconds: number) =>
  authError(
    429,
    'over_email_send_rate_limit',
    `For security purposes, you can only request this after ${seconds} seconds.`,
  )

/** The password saves the app sent (Supabase: PUT /user). */
const passwordSaves = (auth: AuthMock) =>
  auth.calls('user').filter((request) => request.method === 'PUT')

let auth: AuthMock

test.beforeEach(async ({ page }) => {
  auth = await mockSupabaseAuth(page)
  // Signed in, Home loads the rider's profile.
  await mockProfileServer(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
})

async function signUp(page: Page, password: string) {
  await page.goto('/sign-in')
  await button(page, 'Create an account').click()
  await field(page, 'Email').fill(RIDER.email)
  await passwordField(page, 'New password (at least 8 characters)').fill(password)
  await button(page, 'Create account').click()
  await expect(title(page, 'Check your email')).toBeVisible()
}

async function confirm(page: Page, code = '123456') {
  await field(page, 'Code from the email').fill(code)
  await button(page, 'Confirm').click()
  await expect(title(page, 'Home')).toBeVisible()
}

test.describe('finishing an abandoned sign-up (390×844)', () => {
  test('signing up again sends a new code, and the password typed this time is saved after confirming', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    auth.answer('signup', unconfirmedAccount())
    await signUp(page, 'second-pass')

    await expect(page.getByText(`We sent a code to ${RIDER.email}. Enter it here.`)).toBeVisible()
    await expect(countdown(page)).toBeDisabled()
    await expect(page.getByRole('alert')).toHaveCount(0)
    expect(auth.calls('signup')[0].body).toMatchObject({
      email: RIDER.email,
      password: 'second-pass',
    })

    await confirm(page)
    await expect.poll(() => passwordSaves(auth).length).toBe(1)
    expect(passwordSaves(auth)[0].body).toMatchObject({ password: 'second-pass' })
    // Saved only once the code proved the email is theirs.
    const order = auth.requests
      .filter((request) => request.endpoint === 'verify' || request.method === 'PUT')
      .map((request) => request.endpoint)
    expect(order).toEqual(['verify', 'user'])
    await expect(toastRegion(page)).not.toContainText("wasn't saved")
    expect(errors).toEqual([])
  })

  test("within Supabase's minute: the code step opens and counts down from the time left", async ({
    page,
  }) => {
    const errors = collectErrors(page)
    auth.answer('signup', waitAnswer(42))
    await signUp(page, 'second-pass')

    await expect(countdown(page)).toBeDisabled()
    const seconds = Number(/\d+/.exec(await countdown(page).innerText())?.[0])
    expect(seconds).toBeGreaterThan(30)
    expect(seconds).toBeLessThanOrEqual(42)
    await expect(page.getByRole('alert')).toHaveCount(0)

    // The code sent moments ago still works, and this password is the one kept.
    await confirm(page)
    await expect.poll(() => passwordSaves(auth).length).toBe(1)
    expect(passwordSaves(auth)[0].body).toMatchObject({ password: 'second-pass' })
    // The browser logs Supabase's refusal as a failed load.
    expect(errors.filter((error) => !error.includes('429'))).toEqual([])
  })

  test('a new account saves no password after confirming: it has this one already', async ({
    page,
  }) => {
    await signUp(page, 'long-enough')
    await confirm(page)
    // A save would go out straight after the confirmation; by the Garage it would be recorded.
    await page.goto('/garage')
    await expect(page.getByText(`Signed in as ${RIDER.email}`)).toBeVisible()
    expect(passwordSaves(auth)).toHaveLength(0)
  })

  test('privacy: a confirmed address gets exactly the screen an unconfirmed or new one gets', async ({
    page,
  }) => {
    /** The whole Sign in screen after "Create account", digits aside (the countdown). */
    async function screenAfterSignUp(answer: Answer | undefined): Promise<string[]> {
      if (answer) auth.answer('signup', answer)
      await signUp(page, 'second-pass')
      await expect(countdown(page)).toBeDisabled()
      const screen = page.locator('.signin')
      const normalize = (text: string) => text.replace(/\d+/g, '#')
      return [normalize(await screen.innerText()), normalize(await screen.innerHTML())]
    }

    const newAccount = await screenAfterSignUp(undefined)
    const confirmed = await screenAfterSignUp(madeUpAccount())
    const unconfirmed = await screenAfterSignUp(unconfirmedAccount())
    const unconfirmedWithinMinute = await screenAfterSignUp(waitAnswer(42))

    expect(confirmed).toEqual(newAccount)
    expect(unconfirmed).toEqual(confirmed)
    expect(unconfirmedWithinMinute).toEqual(confirmed)
    expect(confirmed[0]).toContain('If this email already has a RoadKin account')
  })

  test('a password Supabase will not save: signed in anyway, told how to set it (Latvian)', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    await startInLanguage(page, 'lv')
    auth.answer('signup', unconfirmedAccount())
    auth.answer('user', (request) =>
      request.method === 'PUT'
        ? authError(400, 'current_password_required', 'Current password required.')
        : undefined,
    )
    await page.goto('/sign-in')
    await button(page, 'Izveidot kontu').click()
    await field(page, 'E-pasts').fill(RIDER.email)
    await passwordField(page, 'Jauna parole (vismaz 8 rakstzīmes)').fill('second-pass')
    await button(page, 'Izveidot kontu').click()
    await expect(title(page, 'Pārbaudi e-pastu')).toBeVisible()
    await expectTouchTargets(page)

    await field(page, 'Kods no e-pasta').fill('123456')
    await button(page, 'Apstiprināt').click()
    await expect(toastRegion(page)).toHaveText(
      'Jaunā parole netika saglabāta. To vari iestatīt, atjaunojot paroli.',
    )
    await expect(page).toHaveURL('/')
    await expectNoHorizontalOverflow(page)
    expect(errors.filter((error) => !error.includes('400'))).toEqual([])
  })
})
