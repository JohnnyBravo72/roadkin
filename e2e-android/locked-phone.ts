/**
 * Does the Android app record with the phone locked (docs/NATIVE_APP_PLAN.md, N3)? Run by
 * .github/workflows/android.yml on an emulator: starts a recording in the app, locks the phone and
 * puts it into Android's deepest sleep (Doze), rides a made-up road, then unlocks and reads the
 * app's own report. A real phone has more ways to stop an app: this only shows the app does its part.
 *
 * node e2e-android/locked-phone.ts <the APK>
 */
import { _android } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

const PKG = 'lv.roadkin.app.test'
const LOCKED_S = 180
const METRES_PER_S = 15
const OUT = 'android-test-results'

const adb = (...args: string[]) => execFileSync('adb', args, { encoding: 'utf8' })
const shell = (command: string) => adb('shell', command)
let metres = 0
/** A made-up road: straight north from the sea off Kurzeme. */
const ride = () => adb('emu', 'geo', 'fix', '20.5', String(56.5 + metres / 111_195))

function check(ok: boolean, what: string) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`)
  if (!ok) process.exitCode = 1
}

mkdirSync(OUT, { recursive: true })
adb('install', '-r', process.argv[2])
for (const p of ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'POST_NOTIFICATIONS'])
  shell(`pm grant ${PKG} android.permission.${p}`)
shell('settings put secure location_mode 3')
adb('logcat', '-c')
ride()
shell(`am start -W -n ${PKG}/lv.roadkin.app.MainActivity`)

const [device] = await _android.devices()
device.setDefaultTimeout(60_000)
let page = await (await device.webView({ pkg: PKG })).page()
await page.getByRole('button', { name: 'Start recording' }).waitFor()
await device.screenshot({ path: `${OUT}/1-before.png` })
await page.getByRole('button', { name: 'Start recording' }).click()
await page.getByRole('button', { name: 'Stop recording' }).waitFor()
for (let i = 0; i < 5; i++) {
  ride()
  await sleep(1000)
}
await device.screenshot({ path: `${OUT}/2-recording.png` })

console.log(`Locked for ${LOCKED_S} s`)
shell('input keyevent KEYCODE_SLEEP')
shell('dumpsys battery unplug')
console.log(shell('dumpsys deviceidle force-idle').trim())
const lockedAt = Date.now()
for (let next = Date.now(); Date.now() - lockedAt < LOCKED_S * 1000; next += 1000) {
  metres += METRES_PER_S
  ride()
  await sleep(Math.max(0, next + 1000 - Date.now()))
}
check(shell('dumpsys power').includes('mWakefulness=Asleep'), 'the phone slept to the end')
check(shell(`dumpsys activity services ${PKG}`).includes('isForeground=true'), 'the recorder runs')

shell('dumpsys deviceidle unforce')
shell('dumpsys battery reset')
shell('input keyevent KEYCODE_WAKEUP')
shell('wm dismiss-keyguard')
shell(`am start -W -n ${PKG}/lv.roadkin.app.MainActivity`)
await device.screenshot({ path: `${OUT}/3-unlocked.png` })
page = await (await device.webView({ pkg: PKG })).page()
await page.getByRole('button', { name: 'Stop recording' }).click()
const report = (await page.locator('.rec-test__report pre').textContent()) ?? ''
await device.screenshot({ path: `${OUT}/4-report.png` })
console.log(`\n${report}\n`)

const number = (pattern: RegExp) => Number(pattern.exec(report)?.[1] ?? NaN)
const km = number(/^Distance: ([\d.]+) km/m)
const readingsOff = number(/of them (\d+) with the screen off/)
check(report.includes('Gaps over 1 min without a reading: 0'), 'no gap')
// The emulator's own GPS skips a few seconds now and then; over 15 s would be a gap in Record.
const wait = number(/with the screen off: (\d+) s$/m)
check(
  readingsOff > LOCKED_S / 2 && wait <= 5,
  `${readingsOff} readings, the longest wait ${wait} s`,
)
check(
  Math.abs(km * 1000 - metres) < metres * 0.05,
  `${km} km recorded of ${metres / 1000} km ridden`,
)
check(!/56\.5|20\.5/.test(report), 'no position in the report')

await page.getByRole('button', { name: 'Clear this run' }).click()
await page.getByRole('button', { name: /^Tap again/ }).click()
await page.getByRole('button', { name: 'Start recording' }).waitFor()
check(
  !shell(`run-as ${PKG} ls no_backup`).includes('recording.csv'),
  'Clear deletes the readings from the phone',
)
await device.close()
