import { expect, test, type Page } from '@playwright/test'
import { collectErrors, expectWordsFit, startInLanguage } from './helpers'
import { mockGarageServer } from './garageMock'
import { mockKinServer } from './kinMock'
import { mockProfileServer } from './profileMock'
import { mockSupabaseAuth, RIDER, startSignedIn } from './supabaseMock'
import { FAKE_SUPABASE_URL } from './fakeSupabase'

/**
 * This phone's registration for notifications, checked each time the app opens (RK-206): put right
 * by itself where it can be, otherwise a warning on Home, on the web and in the Android app.
 */
interface Phone {
  allowed: 'granted' | 'denied' | 'default'
  /** The address the phone holds, or null. */
  holds: string | null
  /** Registering again fails. */
  refuses?: boolean
}
const WEB = 'https://fcm.googleapis.com/fcm/send/'

/** The server: which addresses were saved and removed, and which the push service called gone. */
async function mockPush(page: Page, gone: string[] = []) {
  const saved: string[] = []
  const removed: string[] = []
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/{save,remove}_*push*`, async (route) => {
    const body = (route.request().postDataJSON() ?? {}) as { endpoint?: string; token?: string }
    const address = body.endpoint ?? body.token ?? ''
    if (route.request().url().includes('remove_')) {
      removed.push(address)
      return route.fulfill({ json: true })
    }
    if (gone.includes(address))
      return route.fulfill({ status: 400, json: { code: '22023', message: 'push.gone' } })
    saved.push(address)
    return route.fulfill({ status: 204 })
  })
  return { saved, removed }
}

/** A browser with a service worker that can register for push. */
const webPhone = (page: Page, phone: Phone) =>
  page.addInitScript(
    ({ phone, WEB }) => {
      const subscription = (name: string) => ({
        endpoint: WEB + name,
        toJSON: () => ({ endpoint: WEB + name, keys: { p256dh: 'k', auth: 'a' } }),
        unsubscribe: async () => ((phone.holds = null), true),
      })
      const pushManager = {
        getSubscription: async () => (phone.holds ? subscription(phone.holds) : null),
        subscribe: async () => {
          if (phone.refuses) throw new Error('refused')
          phone.holds ??= 'new'
          return subscription(phone.holds)
        },
      }
      Object.defineProperty(navigator.serviceWorker, 'getRegistration', {
        value: async () => ({ pushManager }),
      })
      Object.defineProperty(Notification, 'permission', { get: () => phone.allowed })
      Notification.requestPermission = async () => {
        phone.refuses = false
        return (phone.allowed = 'granted')
      }
    },
    { phone, WEB },
  )

/** RoadKin's Android app (PushPlugin.java). */
const androidPhone = (page: Page, phone: Phone) =>
  page.addInitScript((phone) => {
    const answer = () => (phone.holds ? { token: phone.holds, p256dh: 'k', auth: 'a' } : undefined)
    const push: Record<string, () => unknown> = {
      state: () => ({ available: true, allowed: phone.allowed, on: phone.holds !== null }),
      current: answer,
      start: () => ((phone.holds ??= 'new'), answer()),
      renew: () => ((phone.holds = 'new'), answer()),
      end: () => ((phone.holds = null), undefined),
    }
    Object.assign(window, {
      Capacitor: {
        isNativePlatform: () => true,
        nativePromise: async (plugin: string, method: string) =>
          plugin === 'RoadKinPush' ? push[method]?.() : {},
      },
    })
  }, phone)

async function start(page: Page, { chosen = true } = {}) {
  await mockSupabaseAuth(page)
  await mockProfileServer(page, { display_name: 'Mārtiņš Ozols' })
  await mockGarageServer(page)
  await mockKinServer(page)
  await startSignedIn(page)
  if (chosen)
    await page.addInitScript((id) => localStorage.setItem('roadkin.pushFor', id), RIDER.id)
}
const warning = (page: Page) =>
  page.getByRole('region', { name: "Notifications don't work on this phone" })

for (const [name, put, address] of [
  ['web', webPhone, WEB],
  ['Android app', androidPhone, ''],
] as const) {
  test(`${name}: a lost registration comes back by itself`, async ({ page }) => {
    const errors = collectErrors(page)
    await start(page)
    const server = await mockPush(page)
    await put(page, { allowed: 'granted', holds: null })
    await page.goto('/')
    await expect.poll(() => server.saved).toContain(`${address}new`)
    await expect(warning(page)).toBeHidden()
    expect(errors).toEqual([])
  })

  test(`${name}: an address the push service called gone is replaced`, async ({ page }) => {
    await start(page)
    const server = await mockPush(page, [`${address}dead`])
    await put(page, { allowed: 'granted', holds: 'dead' })
    await page.goto('/')
    await expect.poll(() => server.saved).toContain(`${address}new`)
    await expect(warning(page)).toBeHidden()
  })

  test(`${name}: signed out and in again, they are on again without asking`, async ({ page }) => {
    await start(page, { chosen: false })
    const server = await mockPush(page)
    await put(page, { allowed: 'granted', holds: 'kept' })
    await page.goto('/settings/account')
    await expect.poll(() => server.saved).toEqual([`${address}kept`])
    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible()
    expect(server.removed).toHaveLength(1)

    await page.getByLabel('Email', { exact: true }).fill(RIDER.email)
    await page.locator('input[type=password]').fill('right-password')
    await page.getByRole('button', { name: 'Sign in & ride' }).click()
    await expect.poll(() => server.saved).toEqual([`${address}kept`, `${address}new`])
    await expect(warning(page)).toBeHidden()
  })

  test(`${name}: blocked by the phone, Home warns and leads to how to allow them`, async ({
    page,
  }) => {
    await start(page)
    await mockPush(page)
    await put(page, { allowed: 'denied', holds: null })
    await page.goto('/')
    await expect(warning(page)).toContainText("a friend's SOS won't reach you here")
    await warning(page).getByRole('link', { name: 'How to allow them' }).click()
    await expect(page.getByText("blocked in this phone's settings")).toBeVisible()
  })
}

test('what the app can’t put right, one tap does; the warning then goes', async ({ page }) => {
  await start(page)
  const server = await mockPush(page)
  await webPhone(page, { allowed: 'default', holds: null, refuses: true })
  await page.goto('/')
  await warning(page).getByRole('button', { name: 'Turn on again' }).click()
  await expect(warning(page)).toBeHidden()
  await expect(page.getByText('Notifications are on again.')).toBeVisible()
  expect(server.saved).toContain(`${WEB}new`)
})

test('kept off, it doesn’t come back; and it never shows to who hadn’t turned them on', async ({
  page,
}) => {
  await start(page)
  await mockPush(page)
  await webPhone(page, { allowed: 'denied', holds: null })
  await page.goto('/')
  await warning(page).getByRole('button', { name: 'Keep them off' }).click()
  await expect(warning(page)).toBeHidden()
  expect(await page.evaluate(() => localStorage.getItem('roadkin.pushFor'))).toBeNull()

  const other = await page.context().newPage()
  await start(other, { chosen: false })
  await mockPush(other)
  await webPhone(other, { allowed: 'denied', holds: null })
  await other.goto('/')
  await expect(other.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(other.getByRole('button', { name: /SOS/ }).first()).toBeVisible()
  await expect(warning(other)).toBeHidden()
})

for (const language of ['lv', 'ru'] as const) {
  test(`the warning fits a small phone (${language})`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await startInLanguage(page, language)
    await start(page)
    await mockPush(page)
    await webPhone(page, { allowed: 'default', holds: null, refuses: true })
    await page.goto('/')
    await expect(page.locator('#push-warning')).toBeVisible()
    await expectWordsFit(page)
    await page.screenshot({ path: `test-results/push-warning-${language}.png` })
  })
}
