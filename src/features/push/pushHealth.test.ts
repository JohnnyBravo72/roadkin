import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkPush, turnPushOn } from './pushHealth'
import { pushChosenFor, rememberPushFor } from './thisPhone'

const api = vi.hoisted(() => ({ savePushSubscription: vi.fn(), removePushSubscription: vi.fn() }))
vi.mock('../../lib/api/push', () => api)

type Subscription = { endpoint: string; unsubscribe: () => Promise<boolean> }

/** A browser: what it holds, and a new address each time it registers. */
const browser = {
  holds: null as Subscription | null,
  permission: 'granted',
  refuses: false,
  made: 0,
}
const holding = (endpoint: string): Subscription => ({
  endpoint,
  unsubscribe: () => {
    browser.holds = null
    return Promise.resolve(true)
  },
})
const online = vi.spyOn(navigator, 'onLine', 'get')
const check = (stillHere = true) => checkPush('u1', 'lv', () => stillHere)
const savedAddresses = () =>
  api.savePushSubscription.mock.calls.map(([one]) => (one as Subscription).endpoint)

beforeEach(() => {
  localStorage.clear()
  Object.assign(browser, { holds: null, permission: 'granted', refuses: false, made: 0 })
  online.mockReturnValue(true)
  api.savePushSubscription.mockReset().mockResolvedValue('saved')
  api.removePushSubscription.mockReset().mockResolvedValue(true)
  vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'BKey')
  vi.stubGlobal('PushManager', class {})
  vi.stubGlobal('Notification', {
    get permission() {
      return browser.permission
    },
    requestPermission: () => Promise.resolve(browser.permission),
  })
  const pushManager = {
    getSubscription: () => Promise.resolve(browser.holds),
    // As browsers do: the registration they hold, dead or not, before a new one.
    subscribe: () => {
      if (browser.refuses) return Promise.reject(new Error('refused'))
      browser.holds ??= holding(`new-${++browser.made}`)
      return Promise.resolve(browser.holds)
    },
  }
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: () => Promise.resolve({ pushManager }) },
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  delete (window as { Capacitor?: unknown }).Capacitor
})

describe('in a browser', () => {
  it('saves the registration it has, and remembers whose it is', async () => {
    browser.holds = holding('kept')
    expect(await check()).toBe('ok')
    expect(savedAddresses()).toEqual(['kept'])
    expect(pushChosenFor()).toBe('u1')
  })

  it('says nothing to a rider who never turned them on here', async () => {
    expect(await check()).toBe('off')
    rememberPushFor('u2')
    expect(await check()).toBe('off')
    expect(api.savePushSubscription).not.toHaveBeenCalled()
  })

  it('registers a lost one again', async () => {
    rememberPushFor('u1')
    expect(await check()).toBe('ok')
    expect(savedAddresses()).toEqual(['new-1'])
  })

  it('replaces an address the push service called gone, though the browser still holds it', async () => {
    browser.holds = holding('dead')
    api.savePushSubscription.mockResolvedValueOnce('gone')
    expect(await check()).toBe('ok')
    expect(savedAddresses()).toEqual(['dead', 'new-1'])
  })

  it('warns when the browser refuses a new one', async () => {
    rememberPushFor('u1')
    browser.refuses = true
    expect(await check()).toBe('lost')
  })

  it('warns when the phone blocks them, and when the permission was taken back', async () => {
    rememberPushFor('u1')
    browser.permission = 'denied'
    expect(await check()).toBe('blocked')
    browser.permission = 'default'
    expect(await check()).toBe('lost')
  })

  it('warns when the server refuses it, but not only because there is no network', async () => {
    browser.holds = holding('kept')
    api.savePushSubscription.mockResolvedValue('failed')
    expect(await check()).toBe('lost')
    api.savePushSubscription.mockResolvedValue('offline')
    expect(await check()).toBeNull()
    browser.holds = null
    online.mockReturnValue(false)
    expect(await check()).toBeNull()
  })

  it('leaves nothing behind for a rider who signed out meanwhile', async () => {
    rememberPushFor('u1')
    expect(await check(false)).toBeNull()
    expect(browser.holds).toBeNull()
    expect(api.savePushSubscription).not.toHaveBeenCalled()
  })

  it('turned on by the rider, a dead address is replaced too', async () => {
    browser.holds = holding('dead')
    api.savePushSubscription.mockResolvedValueOnce('gone')
    expect(await turnPushOn('u1', 'lv')).toBe('on')
    expect(savedAddresses()).toEqual(['dead', 'new-1'])
    expect(pushChosenFor()).toBe('u1')
  })
})

describe('in the Android app', () => {
  const app = { available: true, allowed: 'granted', on: true, token: 'token-1' as string | null }

  beforeEach(() => {
    Object.assign(app, { available: true, allowed: 'granted', on: true, token: 'token-1' })
    const nativePromise = (_: string, method: string) => {
      if (method === 'state') return Promise.resolve({ ...app })
      if (method === 'renew') app.token = 'token-2'
      if (method === 'start') app.on = true
      if (!app.token) return Promise.reject(new Error('No address from Google'))
      return Promise.resolve(app.on ? { token: app.token, p256dh: 'k', auth: 'a' } : undefined)
    }
    Object.assign(window, { Capacitor: { isNativePlatform: () => true, nativePromise } })
  })

  it('saves its address, and gets another when Google called it gone', async () => {
    expect(await check()).toBe('ok')
    api.savePushSubscription.mockResolvedValueOnce('gone')
    expect(await check()).toBe('ok')
    expect(savedAddresses()).toEqual(['fcm-app:token-1', 'fcm-app:token-1', 'fcm-app:token-2'])
  })

  it('comes back when it was off for a rider who had them on', async () => {
    rememberPushFor('u1')
    app.on = false
    expect(await check()).toBe('ok')
  })

  it.each([
    ['denied', 'blocked'],
    ['prompt', 'lost'],
  ])('%s by the phone: warns, and the server stops counting on it', async (allowed, says) => {
    rememberPushFor('u1')
    app.allowed = allowed
    expect(await check()).toBe(says)
    expect(api.removePushSubscription).toHaveBeenCalledWith('fcm-app:token-1')
  })

  it('warns when Google gives no address', async () => {
    rememberPushFor('u1')
    app.token = null
    expect(await check()).toBe('lost')
  })
})
