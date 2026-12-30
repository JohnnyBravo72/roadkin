import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { GUEST_STORAGE_KEY, INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import {
  HOME_TITLE,
  collectErrors,
  expectNoHorizontalOverflow,
  expectTouchTargets,
  startInLanguage,
  tabBar,
  toastRegion,
} from './helpers'
import { mockProfileServer } from './profileMock'
import { authError, mockSupabaseAuth, RIDER, type AuthMock } from './supabaseMock'

/**
 * Sign-in against a fake Supabase (e2e/supabaseMock.ts): nothing here reaches the real project.
 * These tests start like a visitor who has seen the intro (intro.spec.ts tests the very first
 * launch): no account, no guest choice.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const title = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const passwordField = (page: Page, name = 'Password') => page.getByLabel(name, { exact: true })

/** Supabase Auth's error for a Google page whose one-time state was already used. */
const REUSED_GOOGLE_STATE =
  'error=invalid_request&error_code=bad_oauth_state&error_description=OAuth+state+not+found+or+expired'

let auth: AuthMock

test.beforeEach(async ({ page }) => {
  auth = await mockSupabaseAuth(page)
  // Account and profile also loads the rider's profile.
  await mockProfileServer(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
})

async function signInWithPassword(page: Page) {
  await field(page, 'Email').fill(RIDER.email)
  await passwordField(page).fill('right-password')
  await button(page, 'Sign in & ride').click()
  await expect(title(page, HOME_TITLE)).toBeVisible()
}

test.describe('where the app opens (390×844)', () => {
  test('after the intro the app opens on Sign in; Continue as guest opens Home and is remembered', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    await page.goto('/')
    await expect(title(page, /Find your road/)).toBeVisible()
    await expect(page).toHaveURL('/sign-in')

    await button(page, 'Continue as guest').click()
    await button(page, "Yes, I'm 16 or older").click()
    await expect(title(page, HOME_TITLE)).toBeVisible()
    await expect(tabBar(page)).toBeInViewport()

    await page.reload()
    await expect(title(page, HOME_TITLE)).toBeVisible()
    expect(await page.evaluate((key) => localStorage.getItem(key), GUEST_STORAGE_KEY)).toBe('1')
    expect(errors).toEqual([])
  })
})

test.describe('signing in (390×844)', () => {
  test('email and password: a wrong password says so; the right one signs in and stays signed in', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    // Only the right password gets a session.
    auth.answer('token:password', (request) =>
      request.body?.password === 'right-password'
        ? undefined
        : authError(400, 'invalid_credentials', 'Invalid login credentials'),
    )
    await page.goto('/sign-in')
    await field(page, 'Email').fill(RIDER.email)
    await passwordField(page).fill('wrong-password')
    await button(page, 'Sign in & ride').click()
    await expect(page.getByRole('alert')).toHaveText(
      'Wrong email or password. Signed up with Google? Continue with Google instead.',
    )

    await passwordField(page).fill('right-password')
    await button(page, 'Sign in & ride').click()
    await expect(title(page, HOME_TITLE)).toBeVisible()
    expect(auth.calls('token:password').at(-1)?.body).toMatchObject({
      email: RIDER.email,
      password: 'right-password',
    })

    // The session is kept on the phone.
    await page.goto('/settings/account')
    await expect(page.getByText(RIDER.email)).toBeVisible()
    await page.reload()
    await expect(page.getByText(RIDER.email)).toBeVisible()
    // The browser logs the deliberately refused request as a failed load.
    expect(errors.filter((error) => !error.includes('400'))).toEqual([])
  })

  test('a new account is confirmed with the code from the email', async ({ page }) => {
    await page.goto('/sign-in')
    await button(page, 'Create an account').click()
    await expect(title(page, 'Create your account')).toBeFocused()

    await field(page, 'Your name').fill('Anna')
    await field(page, 'Email').fill(RIDER.email)
    await passwordField(page, 'New password (at least 8 characters)').fill('long-enough')
    await button(page, 'Create account').click()

    await expect(title(page, 'Check your email')).toBeVisible()
    await expect(page.getByText(`We sent a code to ${RIDER.email}. Enter it here.`)).toBeVisible()
    await expect(page.getByRole('button', { name: /New code in \d+ s/ })).toBeDisabled()
    expect(auth.calls('signup')[0].body).toMatchObject({
      email: RIDER.email,
      password: 'long-enough',
      data: { full_name: 'Anna', language: 'en' },
    })

    await field(page, 'Code from the email').fill('123 456')
    await button(page, 'Confirm').click()
    await expect(title(page, HOME_TITLE)).toBeVisible()
    expect(auth.calls('verify')[0].body).toMatchObject({
      email: RIDER.email,
      token: '123456',
      type: 'email',
    })
  })

  test('signing up with an email that already has an account looks the same, and points to signing in', async ({
    page,
  }) => {
    // Supabase's answer for an existing account: like a new one (no session, no identities),
    // but no email goes out.
    auth.answer('signup', (request) => ({
      status: 200,
      body: {
        id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
        aud: 'authenticated',
        role: '',
        email: request.body?.email,
        confirmation_sent_at: '2026-12-02T18:31:00Z',
        app_metadata: { provider: 'email', providers: ['email'] },
        user_metadata: {},
        identities: [],
        created_at: '2026-12-02T18:31:00Z',
        updated_at: '2026-12-02T18:31:00Z',
      },
    }))
    await page.goto('/sign-in')
    await button(page, 'Create an account').click()
    await field(page, 'Your name').fill('Anna')
    await field(page, 'Email').fill(RIDER.email)
    await passwordField(page, 'New password (at least 8 characters)').fill('long-enough')
    await button(page, 'Create account').click()

    await expect(title(page, 'Check your email')).toBeVisible()
    await expect(page.getByText(`We sent a code to ${RIDER.email}. Enter it here.`)).toBeVisible()
    await expect(
      page.getByText(
        "No code after a few minutes? Check your spam folder. If this email already has a RoadKin account (for example through Google), we don't send a code: sign in instead.",
      ),
    ).toBeVisible()
    await button(page, 'Sign in instead').click()
    await expect(title(page, /Find your road/)).toBeVisible()
    await expect(field(page, 'Email')).toHaveValue(RIDER.email)
  })

  test('passwordless: an emailed code signs in', async ({ page }) => {
    await page.goto('/sign-in')
    await button(page, 'Email me a sign-in code instead').click()
    await expect(title(page, 'Sign in with a code')).toBeVisible()
    await field(page, 'Email').fill(RIDER.email)
    await button(page, 'Send code').click()

    await expect(title(page, 'Check your email')).toBeVisible()
    expect(auth.calls('otp')[0].body).toMatchObject({ email: RIDER.email, create_user: true })
    await field(page, 'Code from the email').fill('654321')
    await button(page, 'Confirm').click()
    await expect(title(page, HOME_TITLE)).toBeVisible()
    expect(auth.calls('verify')[0].body).toMatchObject({ token: '654321', type: 'email' })
  })

  test('a forgotten password is reset with a code, then the rider is signed in', async ({
    page,
  }) => {
    await page.goto('/sign-in')
    await button(page, 'Forgot password?').click()
    await expect(title(page, 'Reset your password')).toBeVisible()
    await field(page, 'Email').fill(RIDER.email)
    await button(page, 'Send code').click()

    await expect(
      page.getByText(`We sent a code to ${RIDER.email}. Enter it and choose a new password.`),
    ).toBeVisible()
    expect(auth.calls('recover')[0].body).toMatchObject({ email: RIDER.email })

    await field(page, 'Code from the email').fill('777888')
    await passwordField(page, 'New password (at least 8 characters)').fill('brand-new-pass')
    await button(page, 'Save and sign in').click()

    await expect(title(page, HOME_TITLE)).toBeVisible()
    await expect(toastRegion(page)).toHaveText('Password changed. Welcome back.')
    expect(auth.calls('verify')[0].body).toMatchObject({ token: '777888', type: 'recovery' })
    const update = auth
      .calls('user')
      .find((request) => request.method === 'PUT' && request.body?.password !== undefined)
    expect(update?.body).toMatchObject({ password: 'brand-new-pass' })
  })

  test('Google: out to Google and back, signed in', async ({ page }) => {
    await page.goto('/sign-in')
    await button(page, 'Continue with Google').click()

    await expect(title(page, HOME_TITLE)).toBeVisible()
    const authorize = auth.calls('authorize')[0]
    expect(authorize.query.provider).toBe('google')
    expect(new URL(authorize.query.redirect_to).pathname).toBe('/sign-in')
    expect(auth.calls('token:pkce')[0].body).toMatchObject({ auth_code: 'e2e-oauth-code' })
    // The one-time code doesn't stay in the address.
    expect(new URL(page.url()).searchParams.has('code')).toBe(false)
  })

  test('Google: cancelled sign-in comes back with an explanation', async ({ page }) => {
    auth.answer('authorize', (request) => {
      const back = new URL(request.query.redirect_to)
      back.searchParams.set('error', 'access_denied')
      back.searchParams.set('error_description', 'The user cancelled')
      return { status: 302, headers: { location: back.toString() } }
    })
    await page.goto('/sign-in')
    await button(page, 'Continue with Google').click()

    await expect(page.getByRole('alert')).toHaveText(
      "Signing in with Google didn't finish. Try again.",
    )
    await expect(title(page, /Find your road/)).toBeVisible()
  })

  test('Google: a used Google page reached again with Back is explained on Sign in', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    // Supabase refuses the reused one-time state and, not knowing where the attempt started,
    // sends the browser to the Site URL (Home) with the error in the query and after the #.
    await page.goto(`/?${REUSED_GOOGLE_STATE}#${REUSED_GOOGLE_STATE}&sb=`)

    await expect(page.getByRole('alert')).toHaveText(
      'That Google sign-in had expired or was already used. Try again.',
    )
    await expect(title(page, /Find your road/)).toBeVisible()
    // Nothing of Supabase's error stays in the address, so a reload doesn't repeat it.
    const { pathname, search, hash } = new URL(page.url())
    expect(pathname + search + hash).toBe('/sign-in?google=expired')
    expect(errors).toEqual([])
  })

  test('Google: the same while signed in changes nothing: Home, no message', async ({ page }) => {
    await page.goto('/sign-in')
    await signInWithPassword(page)

    await page.goto(`/?${REUSED_GOOGLE_STATE}#${REUSED_GOOGLE_STATE}&sb=`)
    await expect(title(page, HOME_TITLE)).toBeVisible()
    await expect(page).toHaveURL('/')
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('limits and testing-only email are explained', async ({ page }) => {
    auth.answer('otp', authError(429, 'over_email_send_rate_limit'))
    auth.answer('signup', authError(400, 'email_address_not_authorized'))
    await page.goto('/sign-in')

    await button(page, 'Email me a sign-in code instead').click()
    await field(page, 'Email').fill(RIDER.email)
    await button(page, 'Send code').click()
    await expect(page.getByRole('alert')).toHaveText('Too many tries. Wait a little and try again.')

    await button(page, 'Back to sign in').click()
    await button(page, 'Create an account').click()
    await field(page, 'Your name').fill('Anna')
    await field(page, 'Email').fill('friend@example.com')
    await passwordField(page, 'New password (at least 8 characters)').fill('long-enough')
    await button(page, 'Create account').click()
    await expect(page.getByRole('alert')).toHaveText(
      "We can't email this address yet: RoadKin is still in testing.",
    )
  })

  test('offline: signing in waits for a connection; guest still works', async ({
    page,
    context,
  }) => {
    await page.goto('/sign-in')
    await expect(title(page, /Find your road/)).toBeVisible()
    await context.setOffline(true)

    await expect(
      page.getByText('Signing in needs a connection. You can continue as a guest.'),
    ).toBeVisible()
    await expect(button(page, 'Continue with Google')).toBeDisabled()
    await expect(button(page, 'Sign in & ride')).toBeDisabled()
    await button(page, 'Continue as guest').click()
    await button(page, "Yes, I'm 16 or older").click()
    await expect(title(page, HOME_TITLE)).toBeVisible()
    await context.setOffline(false)
  })

  test('in Latvian', async ({ page }) => {
    await startInLanguage(page, 'lv')
    auth.answer('token:password', authError(400, 'invalid_credentials'))
    await page.goto('/sign-in')
    await expect(button(page, 'Turpināt ar Google')).toBeVisible()
    await field(page, 'E-pasts').fill(RIDER.email)
    await passwordField(page, 'Parole').fill('wrong-password')
    await button(page, 'Pierakstīties un braukt').click()
    await expect(page.getByRole('alert')).toHaveText(
      'Nepareizs e-pasts vai parole. Konts veidots ar Google? Tad turpini ar Google.',
    )
  })
})

test.describe('changing the password in Settings (390×844)', () => {
  test('a code to the account email, then the new password; back on Account and profile', async ({
    page,
  }) => {
    await page.goto('/sign-in')
    await signInWithPassword(page)
    await page.getByRole('link', { name: 'Settings' }).click()
    await page.getByRole('link', { name: 'Account and profile' }).click()
    await expect(page.getByText('Login', { exact: true }).locator('..')).toContainText(
      `Email${RIDER.email}`,
    )
    await page.getByRole('link', { name: /Password/ }).click()
    await expect(title(page, 'Change password')).toBeVisible()

    await button(page, 'Email me a code').click()
    await expect(
      page.getByText(`We sent a code to ${RIDER.email}. Enter it and choose a new password.`),
    ).toBeVisible()
    expect(auth.calls('recover')[0].body).toMatchObject({ email: RIDER.email })

    await field(page, 'Code from the email').fill('246810')
    await passwordField(page, 'New password (at least 8 characters)').fill('twisties-2027')
    await button(page, 'Save new password').click()

    await expect(title(page, 'Account and profile')).toBeVisible()
    await expect(toastRegion(page)).toHaveText('Password changed.')
    expect(auth.calls('verify')[0].body).toMatchObject({ token: '246810', type: 'recovery' })
    const update = auth
      .calls('user')
      .find((request) => request.method === 'PUT' && request.body?.password !== undefined)
    expect(update?.body).toMatchObject({ password: 'twisties-2027' })
  })
})

test.describe('signing out (390×844)', () => {
  test('Sign out ends this device only and returns to Sign in; the next launch opens Sign in', async ({
    page,
  }) => {
    await page.goto('/sign-in')
    await signInWithPassword(page)
    await page.goto('/settings/account')
    await button(page, 'Sign out').click()

    await expect(title(page, /Find your road/)).toBeVisible()
    await expect(toastRegion(page)).toHaveText('Signed out.')
    expect(auth.calls('logout')[0].query.scope).toBe('local')

    await page.goto('/')
    await expect(page).toHaveURL('/sign-in')
  })

  test('Sign out on all devices asks the server to end every session', async ({ page }) => {
    await page.goto('/sign-in')
    await signInWithPassword(page)
    await page.goto('/settings/account')
    await button(page, 'Sign out on all devices').click()

    await expect(title(page, /Find your road/)).toBeVisible()
    await expect(toastRegion(page)).toHaveText('Signed out on all devices.')
    expect(auth.calls('logout')[0].query.scope).toBe('global')
  })
})

test.describe('Sign in steps at 390×844', () => {
  for (const lang of ['en', 'lv']) {
    test(`every step fits, with 44 px touch targets, no SOS pill and "Call 112" (${lang})`, async ({
      page,
    }) => {
      await startInLanguage(page, lang)
      // The background clip as bright as each spot of it ever gets (every frame laid over the
      // others): the text over it has to be readable at every moment of it.
      await page.route('**/media/login-bg.mp4', (route) => route.abort())
      await page.route('**/media/login-bg-poster.jpg', (route) =>
        route.fulfill({
          path: fileURLToPath(new URL('./login-bg-brightest.jpg', import.meta.url)),
        }),
      )
      await page.goto('/sign-in')
      await expect(page.locator('img.login-bg__media')).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      const emergency = page.getByRole('link', {
        name: lang === 'en' ? 'Emergency? Call 112' : 'Ārkārtas situācija? Zvani 112',
      })
      const check = async () => {
        await expectNoHorizontalOverflow(page)
        await expectTouchTargets(page)
        // Not in the app yet: no pill, but 112 is one tap away, with the number in the text.
        await expect(page.locator('button.sos')).toHaveCount(0)
        await expect(emergency).toBeVisible()
        await expect(emergency).toHaveAttribute('href', 'tel:112')
      }
      await check()

      const steps =
        lang === 'en'
          ? {
              create: 'Create an account',
              newPassword: 'New password (at least 8 characters)',
              createButton: 'Create account',
              signInInstead: 'Sign in instead',
              back: 'Back to sign in',
              code: 'Email me a sign-in code instead',
              forgot: 'Forgot password?',
            }
          : {
              create: 'Izveidot kontu',
              newPassword: 'Jauna parole (vismaz 8 rakstzīmes)',
              createButton: 'Izveidot kontu',
              signInInstead: 'Tā vietā pierakstīties',
              back: 'Atpakaļ uz pierakstīšanos',
              code: 'Sūtīt pierakstīšanās kodu uz e-pastu',
              forgot: 'Aizmirsi paroli?',
            }

      await button(page, steps.create).click()
      await check()
      // The code step after a sign-up, with its hint and "Sign in instead".
      await field(page, lang === 'en' ? 'Email' : 'E-pasts').fill(RIDER.email)
      await page.locator('input[name="name"]').fill('Anna')
      await passwordField(page, steps.newPassword).fill('long-enough')
      await button(page, steps.createButton).click()
      await expect(button(page, steps.signInInstead)).toBeVisible()
      await check()
      await button(page, steps.back).click()
      await button(page, steps.code).click()
      await check()
      await field(page, lang === 'en' ? 'Email' : 'E-pasts').fill(RIDER.email)
      await page.getByRole('button', { name: lang === 'en' ? 'Send code' : 'Sūtīt kodu' }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        lang === 'en' ? 'Check your email' : 'Pārbaudi e-pastu',
      )
      await check()
      await button(page, steps.back).click()
      await button(page, steps.forgot).click()
      await check()
      await field(page, lang === 'en' ? 'Email' : 'E-pasts').fill(RIDER.email)
      await page.getByRole('button', { name: lang === 'en' ? 'Send code' : 'Sūtīt kodu' }).click()
      await expect(
        page.getByRole('textbox', {
          name: lang === 'en' ? 'Code from the email' : 'Kods no e-pasta',
        }),
      ).toBeVisible()
      await check()
    })
  }
})
