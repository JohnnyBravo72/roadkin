/**
 * Notifications in the Android app (docs/NATIVE_APP_PLAN.md, N6) on an emulator: a message sealed as
 * the server seals it (supabase/functions/notify) is opened with the phone's own keys, shown as an
 * SOS, and a tap opens its screen. Google's part, carrying it, needs a real phone.
 *
 * node e2e-android/push.ts <the APK>
 */
import { _android } from '@playwright/test'
import { encryptMessage } from '../supabase/functions/notify/webPush.ts'
import { setTimeout as sleep } from 'node:timers/promises'
import { adb, ask, check, OUT, PKG, shell, until } from './phone.ts'

type Call = { sealed?: string }
type Bridge = { nativePromise: (p: string, m: string, o?: Call) => Promise<Phone> }
type StateBridge = {
  nativePromise: (p: string, m: string) => Promise<{ on: boolean; allowed: string }>
}
type Phone = { p256dh: string; auth: string }

adb('install', '-r', process.argv[2])
shell(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`)
shell('input keyevent KEYCODE_WAKEUP')
shell('wm dismiss-keyguard')
shell(`am start -W -n ${PKG}/lv.roadkin.app.MainActivity`)
const [device] = await _android.devices()
device.setDefaultTimeout(60_000)
const page = await (await device.webView({ pkg: PKG })).page()
await page.locator('h1').first().waitFor()

const pretend = (options: Call) =>
  page.evaluate(
    (o) =>
      (window as unknown as { Capacitor: Bridge }).Capacitor.nativePromise(
        'RoadKinPush',
        'pretend',
        o,
      ),
    options,
  )
const phone = await pretend({})
const message = {
  body: 'Žanete asks for help',
  path: 'settings/about',
  tag: 'sos_help:1',
  sos: true,
}
const sealed = await encryptMessage(JSON.stringify(message), phone)
await pretend({ sealed: Buffer.from(sealed).toString('base64url') })
const shown = 'dumpsys notification --noredact'
await until(shown, /Žanete asks for help/, 'the notification')
check(true, "a message sealed as the server's opens on the phone")
check(/channel=sos/.test(ask(shown)), 'an SOS has a channel of its own')

shell('input keyevent KEYCODE_HOME')
shell('cmd statusbar expand-notifications')
/** Where on the screen the notification is, by Android's own account of what is on it. */
let at: RegExpExecArray | null = null
for (let i = 0; i < 20 && !at; i++) {
  // While the screen still moves there is nothing to read yet: then again.
  await sleep(1000)
  at = /text="[^"]*asks for help[^"]*"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(
    ask(
      'rm -f /sdcard/s.xml; uiautomator dump /sdcard/s.xml >/dev/null 2>&1; cat /sdcard/s.xml || true',
    ),
  )
}
await device.screenshot({ path: `${OUT}/push-1-shown.png` })
if (!at) throw new Error("The notification isn't on the screen")
const [left, top, right, bottom] = at.slice(1).map(Number)
shell(`input tap ${(left + right) / 2} ${(top + bottom) / 2}`)
await page.waitForURL((url) => url.pathname === '/settings/about')
check(true, 'a tap opens its screen in the running app')

// Blocked in the phone's settings, the app must know: Home then warns (PushWarning.tsx). Android
// closes the app when that happens.
await device.close()
shell(`pm revoke ${PKG} android.permission.POST_NOTIFICATIONS`)
shell(`am start -W -n ${PKG}/lv.roadkin.app.MainActivity`)
const [again] = await _android.devices()
again.setDefaultTimeout(60_000)
const reopened = await (await again.webView({ pkg: PKG })).page()
await reopened.locator('h1').first().waitFor()
const state = await reopened.evaluate(() =>
  (window as unknown as { Capacitor: StateBridge }).Capacitor.nativePromise('RoadKinPush', 'state'),
)
check(state.on && state.allowed !== 'granted', 'the app knows when the phone blocks notifications')
await again.close()
