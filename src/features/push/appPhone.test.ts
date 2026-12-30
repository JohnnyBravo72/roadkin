import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openedFromNotification } from './appPhone'
import {
  currentSubscription,
  endPushOnThisPhone,
  phonePush,
  rememberPushFor,
  renewPushOnThisPhone,
  startPushOnThisPhone,
} from './thisPhone'

/** The app's side (PushPlugin.java). */
const app = { available: true, allowed: 'prompt', on: false, says: 'granted', path: 'help/s1' }
const phone = { token: 'made-up', p256dh: 'BKey', auth: 'secret' }

beforeEach(() => {
  localStorage.clear()
  Object.assign(app, { available: true, allowed: 'prompt', on: false, says: 'granted' })
  const nativePromise = vi.fn(async (plugin: string, method: string) => {
    expect(plugin).toBe('RoadKinPush')
    if (method === 'state') return { ...app }
    if (method === 'takePath') {
      const { path } = app
      app.path = ''
      return path ? { path } : {}
    }
    if (method === 'end') app.on = false
    if (method === 'start') {
      app.allowed = app.says
      if (app.says === 'denied') throw Object.assign(new Error('no'), { code: 'denied' })
      app.on = true
    }
    return app.on ? phone : undefined
  })
  Object.assign(window, { Capacitor: { isNativePlatform: () => true, nativePromise } })
})
afterEach(() => {
  delete (window as { Capacitor?: unknown }).Capacitor
})

describe('notifications in the Android app (N6)', () => {
  it('asks, turns on with an address of its own, and off again', async () => {
    expect(await phonePush()).toBe('off')
    const subscription = await startPushOnThisPhone()
    expect(subscription?.toJSON()).toEqual({
      endpoint: 'fcm-app:made-up',
      keys: { p256dh: 'BKey', auth: 'secret' },
    })
    expect(await phonePush()).toBe('on')
    expect((await currentSubscription())?.endpoint).toBe('fcm-app:made-up')
    await endPushOnThisPhone()
    expect(await phonePush()).toBe('off')
    expect(await currentSubscription()).toBeNull()
  })

  it('stays off when the rider says no, and says how to allow it', async () => {
    app.says = 'denied'
    expect(await startPushOnThisPhone()).toBeNull()
    expect(await phonePush()).toBe('denied')
  })

  it('offers nothing in an app file without them', async () => {
    app.available = false
    expect(await phonePush()).toBe('app')
    rememberPushFor('u1')
    expect(await renewPushOnThisPhone('u1')).toBeNull()
  })

  it('comes back by itself only for the rider who turned them on here', async () => {
    app.allowed = 'granted'
    rememberPushFor('u1')
    expect(await renewPushOnThisPhone('u2')).toBeNull()
    expect((await renewPushOnThisPhone('u1'))?.endpoint).toBe('fcm-app:made-up')
  })

  it("opens a tapped notification's screen once", async () => {
    expect(await openedFromNotification()).toBe('help/s1')
    expect(await openedFromNotification()).toBeNull()
  })
})
