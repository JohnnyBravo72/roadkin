/**
 * Record in the Android app (docs/NATIVE_APP_PLAN.md, N3) on an emulator, from Start ride to Save:
 * the phone locked, its page closed by Android, and the whole app killed, as by an empty battery.
 * Nothing recorded may be lost, and only the time the app was dead may show as a gap. Offline, with
 * a made-up session, so it never talks to the real server.
 *
 * VITE_SUPABASE_URL=… node e2e-android/record.ts <the APK>
 */
import { setTimeout as sleep } from 'node:timers/promises'
import { adb, ask, check, OUT, PKG, shell, until } from './phone.ts'
import {
  device,
  files,
  freshApp,
  jump,
  metres,
  openApp,
  recorderRuns,
  ridden,
  ride,
  startRecording,
  stopRecording,
} from './rider.ts'

// Root only to close the page the way Android does when it needs the memory.
adb('root')
adb('wait-for-device')
adb('logcat', '-c')
let page = await freshApp(process.argv[2])
await startRecording(page, async () => {
  await device.screenshot({ path: `${OUT}/record-1-start.png` })
})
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
jump(400)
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

await stopRecording(page)
await page.getByRole('button', { name: 'Save ride' }).click()
await page.getByRole('heading', { name: 'Ride kept on this phone' }).waitFor()
check(!recorderRuns(), 'Stop ends the recorder')
for (let i = 0; i < 20 && files().includes('ride-'); i++) await sleep(250)
check(!files().includes('ride-'), "the recorder's file is gone once the ride is kept")
await device.screenshot({ path: `${OUT}/record-5-kept.png` })
const inLog = ask("logcat -d | grep -c '56\\.50[0-9][0-9][0-9][0-9]' || true").trim()
check(inLog === '0', `no position in the phone's log (${inLog} lines)`)
await device.close()
