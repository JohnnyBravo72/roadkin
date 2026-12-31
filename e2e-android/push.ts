/**
 * Notifications in the Android app (docs/NATIVE_APP_PLAN.md, N6) on an emulator: a message sealed as
 * the server seals it (supabase/functions/notify) is opened with the phone's own keys, shown as an
 * SOS, and a tap opens its screen. Google's part, carrying it, needs a real phone.
 *
 * node e2e-android/push.ts <the APK>
 */
import { _android } from '@playwright/test'
import { encryptMessage } from '../supabase/functions/notify/webPush.ts'
import { adb, ask, check, OUT, PKG, shell, tapOnScreen, until } from './phone.ts'

type Call = { sealed?: string }
type Bridge = { nativePromise: (p: string, m: string, o?: Call) => Promise<Phone> }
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
await tapOnScreen(/asks for help/, {
  // The list opens again if the home screen closed it.
  inside: /asks for help/,
  shot: () => device.screenshot({ path: `${OUT}/push-1-shown.png` }),
})
await page.waitForURL((url) => url.pathname === '/settings/about')
check(true, 'a tap opens its screen in the running app')
await device.close()
