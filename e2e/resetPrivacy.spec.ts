import { expect, test, type Page } from '@playwright/test'
import { INTRO_SEEN_STORAGE_KEY } from './fakeSupabase'
import { collectErrors } from './helpers'
import {
  emailLimitReached,
  emailWait,
  mockSupabaseAuth,
  RIDER,
  type Answer,
  type AuthMock,
} from './supabaseMock'

/**
 * "Forgot password?" never reveals whether an address has an account (RK-023, ARCHITECTURE.md
 * §6). Supabase answers an address with no account with OK and sends nothing. It refuses only an
 * address it is really emailing: one emailed under a minute ago, or any while the project's
 * hourly email limit is used up. The app shows the same reset step either way.
 */
test.use({ storageState: { cookies: [], origins: [] } })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const countdown = (page: Page) => page.getByRole('button', { name: /New code in \d+ s/ })
const secondsLeft = async (page: Page) => Number(/\d+/.exec(await countdown(page).innerText())?.[0])

let auth: AuthMock

test.beforeEach(async ({ page }) => {
  auth = await mockSupabaseAuth(page)
  await page.addInitScript((key) => localStorage.setItem(key, '1'), INTRO_SEEN_STORAGE_KEY)
})

async function askForResetCode(page: Page) {
  await page.goto('/sign-in')
  await button(page, 'Forgot password?').click()
  await field(page, 'Email').fill(RIDER.email)
  await button(page, 'Send code').click()
  await expect(field(page, 'Code from the email')).toBeVisible()
  await expect(countdown(page)).toBeDisabled()
}

test.describe('Forgot password never reveals an account (390×844)', () => {
  test('the reset step is the same for an address with no account and for one Supabase refuses', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    const answers: [string, Answer | undefined][] = [
      ['no account: Supabase says OK and sends nothing', undefined],
      ['an account emailed under a minute ago', emailWait(42)],
      ["an account while the project's hourly email limit is used up", emailLimitReached()],
    ]
    const screens: string[][] = []
    for (const [name, answer] of answers) {
      if (answer) auth.answer('recover', answer)
      await askForResetCode(page)
      // A full minute for every address, never Supabase's own number.
      expect(await secondsLeft(page), name).toBeGreaterThan(50)
      await expect(page.getByRole('alert'), name).toHaveCount(0)
      // The whole Sign in screen, digits aside (the countdown ticks).
      const screen = page.locator('.signin')
      const digitsAside = (text: string) => text.replace(/\d+/g, '#')
      screens.push([digitsAside(await screen.innerText()), digitsAside(await screen.innerHTML())])
    }

    expect(auth.calls('recover')).toHaveLength(3)
    expect(screens[1]).toEqual(screens[0])
    expect(screens[2]).toEqual(screens[0])
    expect(screens[0][0]).toContain('We only send a code to an email that has a RoadKin account.')
    // The browser logs Supabase's refusals as failed loads.
    expect(errors.filter((error) => !error.includes('429'))).toEqual([])
  })

  for (const refused of [false, true]) {
    test(`"Send a new code" answers the same whether Supabase sends one or refuses (${refused ? 'refused' : 'sent'})`, async ({
      page,
    }) => {
      await page.clock.install()
      // The first request is answered as usual; the second, after the minute, as this test says.
      auth.answer('recover', () =>
        refused && auth.calls('recover').length > 1 ? emailWait(12) : undefined,
      )
      await askForResetCode(page)
      await page.clock.fastForward(61_000)
      await button(page, 'Send a new code').click()

      await expect(page.getByText('New code sent.')).toBeVisible()
      await expect(countdown(page)).toBeDisabled()
      expect(await secondsLeft(page)).toBeGreaterThan(50)
      await expect(page.getByRole('alert')).toHaveCount(0)
      expect(auth.calls('recover')).toHaveLength(2)
    })
  }
})
