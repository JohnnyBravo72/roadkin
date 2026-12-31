/**
 * What a browser does for the web page and the Android app does itself (docs/NATIVE_APP_PLAN.md,
 * N2), on an emulator: the first screen, links, the Back button, leaving for a browser, sharing,
 * saving a file, the dialler and the camera. Nothing here signs in.
 *
 * node e2e-android/app.ts <the APK>
 */
import { _android } from '@playwright/test'
import { setTimeout as sleep } from 'node:timers/promises'
import { ask, check, OUT, PKG, adb, openLink, shell, until } from './phone.ts'

const resumed = 'dumpsys activity activities | grep -i ResumedActivity'
const ours = new RegExp(PKG.replaceAll('.', '\\.'))
/** Opens the app and sees that it stays in front: a phone just started can put its home screen over it. */
async function openApp() {
  for (let i = 0; i < 10; i++) {
    shell(`am start -W -n ${PKG}/lv.roadkin.app.MainActivity`)
    await sleep(1000)
    if (ours.test(ask(resumed))) return
  }
  throw new Error('The app never stayed in front')
}
const back = () => shell('input keyevent KEYCODE_BACK')

adb('install', '-r', process.argv[2])
adb('logcat', '-c')
// The phone's home screen first: just started, it may not be there yet for Back to leave to.
shell('input keyevent KEYCODE_HOME')
await until(resumed, /launcher(?!.*fallback)/i, 'home screen')
await openApp()
console.log('The app is in front')
const [device] = await _android.devices()
device.setDefaultTimeout(60_000)
const page = await (await device.webView({ pkg: PKG })).page()
page.setDefaultTimeout(30_000)
const path = () => new URL(page.url()).pathname
const at = (wanted: string) => page.waitForURL((url) => url.pathname === wanted)

await page.locator('h1').first().waitFor()
const first = path()
console.log(`Opens at ${first}`)
check(!first.includes('recording-test'), 'the app opens on its own first screen')
await device.screenshot({ path: `${OUT}/app-1-first.png` })

openLink('https://johnnybravo72.github.io/roadkin/settings/about')
await at('/settings/about')
check(true, 'a RoadKin link opens its screen in the app')
await device.screenshot({ path: `${OUT}/app-2-link.png` })

back()
await at(first)
check(true, 'Back goes one screen back')
back()
await until(resumed, /launcher/i, 'the home screen after Back')
check(true, 'Back on the first screen leaves the app')
check(shell(`pidof ${PKG} || true`).trim() !== '', 'and the app stays open behind')

openLink(`${PKG}://sign-in`)
await at('/sign-in')
check(true, "Google's way back opens Sign in")
await device.screenshot({ path: `${OUT}/app-3-sign-in.png` })

/** Something of the phone's own opens over the app; then the app again, as from the home screen. */
async function opensOver(name: string, what: RegExp, start: () => Promise<unknown>) {
  await start()
  await until(resumed, what, name)
  await device.screenshot({ path: `${OUT}/app-${name}.png` })
  check(true, `${name} opens`)
  await openApp()
  check(true, `and the app again after ${name}`)
}
// SOS's "Call 112": the dialler with the number in it, which never calls by itself.
await opensOver('dialler', /dialer/i, () => page.evaluate(() => window.location.assign('tel:112')))
await opensOver('share', /chooser|resolver/i, () =>
  page.evaluate(() =>
    navigator.share({
      text: 'RoadKin',
      files: [new File(['picture'], 'card.jpg', { type: 'image/jpeg' })],
    }),
  ),
)
await opensOver('save', /documentsui/i, () =>
  page.evaluate(() => {
    const { Capacitor } = window as unknown as {
      Capacitor: { nativePromise: (...args: unknown[]) => Promise<unknown> }
    }
    const file = { name: 'route.gpx', type: 'application/gpx+xml', data: btoa('<gpx/>') }
    void Capacitor.nativePromise('RoadKinApp', 'save', file)
  }),
)

shell(`pm grant ${PKG} android.permission.CAMERA`)
const camera = await page.evaluate(async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true })
    const tracks = stream.getVideoTracks()
    tracks.forEach((track) => track.stop())
    return tracks.length > 0 ? 'on' : 'no picture'
  } catch (error) {
    return String(error)
  }
})
check(camera === 'on', `the camera opens in the app (${camera})`)

// Last: the browser stays in front.
await page.evaluate(() => window.location.assign('https://example.com/'))
let left = false
for (let i = 0; i < 40 && !left; i++) {
  left = !ours.test(ask(resumed))
  if (!left) await page.waitForTimeout(250)
}
check(left && path() === '/sign-in', "another site opens in the phone's browser, not in the app")
await device.close()
