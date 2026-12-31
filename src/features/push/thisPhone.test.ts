import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  endPushOnThisPhone,
  forgetPushChoice,
  phonePush,
  pushChosenFor,
  rememberPushFor,
  renewPushOnThisPhone,
} from './thisPhone'

const RENEWED = { endpoint: 'https://fcm.googleapis.com/fcm/send/new' }

function phone({
  permission = 'granted',
  subscription = null as { unsubscribe: () => Promise<boolean> } | null,
} = {}) {
  const pushManager = {
    getSubscription: vi.fn(() => Promise.resolve(subscription)),
    subscribe: vi.fn(() => Promise.resolve(RENEWED)),
  }
  vi.stubGlobal('Notification', { permission })
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: () => Promise.resolve({ pushManager }) },
  })
  return pushManager
}

beforeEach(() => {
  localStorage.clear()
  vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'BKey')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('a phone that lost its registration (RK-206)', () => {
  it('registers again, without asking, for the rider who turned notifications on here', async () => {
    const pushManager = phone()
    rememberPushFor('u1')
    expect(await renewPushOnThisPhone('u1')).toBe(RENEWED)
    expect(pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: 'BKey',
    })
  })

  it.each([
    ['another rider turned them on here', 'u2', 'granted'],
    ['the phone no longer allows notifications', 'u1', 'default'],
    ['they are blocked', 'u1', 'denied'],
  ])('does nothing when %s', async (_, chosen, permission) => {
    const pushManager = phone({ permission })
    rememberPushFor(chosen)
    expect(await renewPushOnThisPhone('u1')).toBeNull()
    expect(pushManager.subscribe).not.toHaveBeenCalled()
  })

  it('does nothing when nobody turned them on here', async () => {
    const pushManager = phone()
    expect(await renewPushOnThisPhone('u1')).toBeNull()
    expect(pushManager.subscribe).not.toHaveBeenCalled()
  })

  it('does nothing while the registration is still there', async () => {
    const pushManager = phone({ subscription: { unsubscribe: () => Promise.resolve(true) } })
    rememberPushFor('u1')
    expect(await renewPushOnThisPhone('u1')).toBeNull()
    expect(pushManager.subscribe).not.toHaveBeenCalled()
  })

  it('signed out, the browser ends it; the same rider signed in again gets it back', async () => {
    const unsubscribe = vi.fn(() => Promise.resolve(true))
    phone({ subscription: { unsubscribe } })
    rememberPushFor('u1')
    await endPushOnThisPhone()
    expect(unsubscribe).toHaveBeenCalled()
    const pushManager = phone()
    expect(await renewPushOnThisPhone('u2')).toBeNull()
    expect(pushManager.subscribe).not.toHaveBeenCalled()
    expect(await renewPushOnThisPhone('u1')).toBe(RENEWED)
  })

  it('turned off, the phone forgets the choice and never registers by itself', async () => {
    const pushManager = phone()
    rememberPushFor('u1')
    forgetPushChoice()
    expect(pushChosenFor()).toBeNull()
    expect(await renewPushOnThisPhone('u1')).toBeNull()
    expect(pushManager.subscribe).not.toHaveBeenCalled()
  })
})

it('an Android app file that knows nothing of notifications offers none', async () => {
  phone()
  vi.stubGlobal('Capacitor', {
    isNativePlatform: () => true,
    nativePromise: () => Promise.resolve(),
  })
  expect(await phonePush()).toBe('app')
})
