/**
 * Record in the Android app (docs/NATIVE_APP_PLAN.md, N3) on an emulator, from Start ride to Save:
 * the phone locked, its page closed by Android, and the whole app killed, as by an empty battery.
 * Nothing recorded may be lost, and only the time the app was dead may show as a gap. Offline, with
 * a made-up session, so it never talks to the real server.
 *
 * VITE_SUPABASE_URL=… node e2e-android/record.ts <the APK>
 */
import { _android, type Page } from '@playwright/test'
import { setTimeout as sleep } from 'node:timers/promises'
import { adb, ask, check, openLink, OUT, PKG, shell, until } from './phone.ts'

const METRES_PER_S = 15
const RIDER = '00000000-0000-4000-8000-00000000e2e1'

let metres = 0
/** A made-up road: straight north from the sea off Kurzeme. */
const place = () => adb('emu', 'geo', 'fix', '20.5', String(56.5 + metres / 111_195))
async function ride(seconds: number) {
  const from = Date.now()
  for (let next = from; Date.now() - from < seconds * 1000; next += 1000) {
    metres += METRES_PER_S
    place()
    await sleep(Math.max(0, next + 1000 - Date.now()))
  }
}
const files = () => ask(`run-as ${PKG} ls no_backup`)
const recorderRuns = () => ask(`dumpsys activity services ${PKG}`).includes('isForeground=true')

// Root only to close the page the way Android does when it needs the memory.
adb('root')
adb('wait-for-device')
adb('install', '-r', process.argv[2])
shell(`pm clear ${PKG}`)
for (const p of ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'POST_NOTIFICATIONS'])
  shell(`pm grant ${PKG} android.permission.${p}`)
shell('settings put secure location_mode 3')
shell('svc wifi disable')
shell('svc data disable')
adb('logcat', '-c')
place()
openLink(`${PKG}://ride`)

let [device] = await _android.devices()
async function thePage(): Promise<Page> {
  device.setDefaultTimeout(60_000)
  const page = await (await device.webView({ pkg: PKG })).page()
  page.setDefaultTimeout(30_000)
  return page
}
/** Once its page or the whole app was killed: connected anew, as the old page stays closed. */
async function openApp(): Promise<Page> {
  await device.close()
  shell('input keyevent KEYCODE_WAKEUP')
  shell('wm dismiss-keyguard')
  shell(`am start -W -n ${PKG}/lv.roadkin.app.MainActivity`)
  ;[device] = await _android.devices()
  return thePage()
}
const kmOf = async (page: Page) => Number(await page.locator('.record__km b').textContent())
/** Waits for the distance on screen to be what was ridden, within 5 % and its last digit. */
async function ridden(page: Page, expected: number, what: string) {
  let km = NaN
  for (let i = 0; i < 20; i++) {
    km = await kmOf(page)
    if (Math.abs(km * 1000 - expected) <= expected * 0.05 + 100) break
    await sleep(500)
  }
  check(
    Math.abs(km * 1000 - expected) <= expected * 0.05 + 100,
    `${what}: ${km} km on screen of ${expected / 1000} km`,
  )
}

let page = await thePage()
await page.locator('h1').first().waitFor()
const key = `sb-${new URL(process.env.VITE_SUPABASE_URL!).hostname.split('.')[0]}-auth-token`
await page.evaluate(
  ([storageKey, id]) => {
    const exp = Math.floor(Date.now() / 1000) + 30 * 86_400
    const part = (value: object) =>
      btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
    const user = {
      id,
      aud: 'authenticated',
      role: 'authenticated',
      email: 'rider@example.test',
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    }
    const claims = { sub: id, role: 'authenticated', aud: 'authenticated', exp }
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part(claims)}.made-up`,
        token_type: 'bearer',
        expires_in: 30 * 86_400,
        expires_at: exp,
        refresh_token: 'made-up',
        user,
      }),
    )
    // What the server answered last: this rider may record.
    localStorage.setItem('roadkin.recordOpen', id)
    localStorage.setItem('roadkin.introSeen', '1')
    localStorage.setItem('roadkin.language', 'en')
    window.location.replace('/ride')
  },
  [key, RIDER] as const,
)
await page.getByRole('button', { name: 'Start ride' }).click()
await page.getByText('Also with the phone locked, in your pocket.').waitFor()
await device.screenshot({ path: `${OUT}/record-1-start.png` })
await page.getByRole('button', { name: 'Start recording' }).click()
await page.getByRole('button', { name: 'Hold to stop recording' }).waitFor()
await until(`dumpsys activity services ${PKG}`, /isForeground=true/, 'the recorder')
await sleep(3000)
const from = metres
await ride(10)
await ridden(page, metres - from, 'in front')
await device.screenshot({ path: `${OUT}/record-2-live.png` })

console.log('Locked, and Android takes the page away')
shell('input keyevent KEYCODE_SLEEP')
await ride(30)
const app = ask(`pidof ${PKG}`).trim()
const renderer = ask('ps -A -o PID,NAME')
  .split('\n')
  .filter((line) => line.includes('webview:sandboxed_process'))
  .map((line) => line.trim().split(/\s+/)[0])
check(renderer.length > 0, "the page's own process found")
for (const pid of renderer) shell(`kill -9 ${pid}`)
await ride(45)
check(ask(`pidof ${PKG}`).trim() === app, 'the app lives on without its page')
check(recorderRuns(), 'and so does the recorder')
page = await openApp()
await page.getByRole('button', { name: 'Hold to stop recording' }).waitFor()
await ridden(page, metres - from, 'opened again')
check((await page.getByText('Not recorded').count()) === 0, 'a locked phone is no gap')
await device.screenshot({ path: `${OUT}/record-3-opened.png` })

console.log('The whole app killed')
const before = metres - from
shell(`am force-stop ${PKG}`)
check(/ride-[0-9a-f-]+\.csv/.test(files()), 'the readings are still on the phone')
metres += 400
place()
await sleep(20_000)
page = await openApp()
await page.getByRole('button', { name: 'Hold to stop recording' }).waitFor()
await ridden(page, before, 'after the crash')
await until(`dumpsys activity services ${PKG}`, /isForeground=true/, 'the recorder again')
await sleep(3000)
const again = metres
await ride(15)
await page.getByText('Not recorded').waitFor()
check(true, 'the time it was dead is a gap')
await ridden(page, before + metres - again, 'it carried on by itself')
await device.screenshot({ path: `${OUT}/record-4-carried-on.png` })

await page.getByRole('button', { name: 'Hold to stop recording' }).press('Enter')
await page.getByRole('button', { name: 'Stop recording', exact: true }).click()
await page.getByRole('button', { name: 'Save ride' }).click()
await page.getByRole('heading', { name: 'Ride kept on this phone' }).waitFor()
check(!recorderRuns(), 'Stop ends the recorder')
for (let i = 0; i < 20 && files().includes('ride-'); i++) await sleep(250)
check(!files().includes('ride-'), "the recorder's file is gone once the ride is kept")
await device.screenshot({ path: `${OUT}/record-5-kept.png` })
const inLog = ask("logcat -d | grep -c '56\\.50[0-9][0-9][0-9][0-9]' || true").trim()
check(inLog === '0', `no position in the phone's log (${inLog} lines)`)
await device.close()
