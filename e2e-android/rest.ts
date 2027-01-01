/**
 * A long stop in the Android app (D97; docs/NATIVE_APP_PLAN.md) on an emulator, locked and on its
 * battery: a 50-minute stop, a phone shut down while resting, a stop of over 3 hours, a long walk
 * during a stop, then slowly on through town, and a queue that creeps forward and then rides on.
 *
 * With a pace of 30 the recorder's waiting goes 30 times faster (a minute is 2 s): on every push.
 * With 1 it is real time: the workflow "Android" started by hand with "real_time".
 *
 * VITE_SUPABASE_URL=… node e2e-android/rest.ts <the APK> <pace> [lunch] [killed] [long] [walk] [queue]
 */
import { setTimeout as sleep } from 'node:timers/promises'
import { ask, check, OUT, PKG, shell, tapOnScreen, until } from './phone.ts'
import {
  device,
  files,
  freshApp,
  go,
  metres,
  openApp,
  recorderRuns,
  ridden,
  ride,
  stand,
  startRecording,
  stopRecording,
} from './rider.ts'

const [apk, paceText, ...asked] = process.argv.slice(2)
const pace = Number(paceText)
const cases = asked.length ? asked : ['lunch', 'killed', 'long', 'walk', 'queue']
const minutes = (n: number) => (n * 60) / pace
/** An emulator can't feel that it is moved: GPS is read this often while resting, in seconds. */
const EVERY_S = Math.max(5, 60 / pace)
const NOTES = 'dumpsys notification --noredact'

const readings = () =>
  Number(ask(`run-as ${PKG} sh -c 'cat no_backup/ride-*.csv' | grep -c '^P'`).trim())
const lock = async () => {
  await device.close()
  shell('input keyevent KEYCODE_SLEEP')
}
const shot = (name: string) => device.screenshot({ path: `${OUT}/rest-${name}.png` })

shell(`setprop debug.roadkin.pace ${pace}`)
shell('dumpsys battery unplug')

const recorderSaid = (what: string) =>
  ask(`run-as ${PKG} sh -c 'cat no_backup/ride-*.csv'`).match(new RegExp(`,${what}.*`, 'g')) ?? []

/** 45 s of riding, then locked and standing still. */
async function rideAndStop(name: string) {
  console.log(`\n${name}, a minute in ${60 / pace} s`)
  const page = await freshApp(apk)
  await startRecording(page)
  const from = metres
  await ride(45)
  await ridden(page, metres - from, 'riding')
  await lock()
  return from
}
async function rests(forMinutes: number) {
  await stand(minutes(forMinutes))
  await until(NOTES, /android.title=String \(Resting\)/, 'Resting in the notification')
  check(true, `after ${forMinutes} minutes it rests, and the notification says so`)
  const actions = /"End ride"[^]*"Keep recording"/.test(ask(NOTES))
  check(actions, 'with End ride and Keep recording')
}
/** Rides on with the phone locked; the first readings may take as long as one look. */
async function ridesOn() {
  await ride(EVERY_S + 60)
  await until(NOTES, /android.title=String \(Recording your ride\)/, 'recording again')
  check(true, 'riding on, it records again by itself')
}
async function noStandingGap(page: Awaited<ReturnType<typeof openApp>>) {
  const gaps = await page.locator('.record-gaps li').allTextContents()
  // "12:30–12:31 · 45 s": at most the first moments of riding on, until the next look. In real time an
  // emulator, which feels nothing, looks every 63 s or so ("1 min"); ridden() limits the same in km.
  check(
    pace > 1
      ? gaps.length === 0
      : gaps.length <= 1 && gaps.every((gap) => /\b(\d+ s|1 min)$/.test(gap)),
    `standing is no gap (${gaps.join('; ') || 'none'})`,
  )
}

if (cases.includes('lunch')) {
  const from = await rideAndStop('A 50-minute stop')
  await rests(17)
  const before = readings()
  await stand(minutes(33))
  const looked = readings() - before
  check(
    looked > 0 && looked <= minutes(33) / EVERY_S + 5,
    `resting, it looked ${looked} times in ${minutes(33)} s`,
  )
  console.log(`Android's deep sleep: ${ask('dumpsys deviceidle get deep').trim()}`)
  const arrived = metres
  await ridesOn()
  const page = await openApp()
  await page.getByRole('button', { name: 'Hold to stop recording' }).waitFor()
  await ridden(page, metres - from, 'the same ride', EVERY_S * 15)
  await noStandingGap(page)
  await shot('1-rode-on')
  await stopRecording(page)
  if (pace === 1) {
    await page.getByText('A long stop:').waitFor()
    await shot('2-stopped')
    await page.getByRole('button', { name: 'End the ride here' }).click()
    await page.getByRole('button', { name: 'Tap again to delete what came after' }).click()
    await ridden(page, arrived - from, 'ended at the stop')
    for (let i = 0; i < 20 && files().includes('ride-'); i++) await sleep(250)
    check(!files().includes('ride-'), "what came after is gone from the recorder's file too")
  } else {
    // Sped up, the stop took a minute or two by the clock: too short to ask about.
    await page.getByRole('button', { name: 'Save ride' }).waitFor()
    await shot('2-stopped')
    const asked = await page.getByText('A long stop:').count()
    check(asked === 0, 'a stop under half an hour brings up no question')
  }
  await page.getByRole('button', { name: 'Save ride' }).click()
  await page.getByRole('heading', { name: 'Ride kept on this phone' }).waitFor()
  await device.close()
}

if (cases.includes('long')) {
  const from = await rideAndStop('A stop of over 3 hours')
  await rests(17)
  await stand(minutes(160))
  check(recorderRuns(), 'after 2 h 57 min it still rests')
  await stand(minutes(8))
  check(!recorderRuns(), 'after 3 hours it ended by itself')
  check(/You stayed in one place/.test(ask(NOTES)), 'and a notification says so')
  const page = await openApp()
  await page.getByRole('heading', { name: 'Ride kept on this phone' }).waitFor()
  await page.getByText('It ended by itself after 3 hours without moving.').waitFor()
  await ridden(page, metres - from, 'saved up to the stop')
  await shot('5-over')
  await device.close()
}

if (cases.includes('killed')) {
  const from = await rideAndStop('Shut down while resting')
  await rests(17)
  shell(`am force-stop ${PKG}`)
  check(!recorderRuns(), 'shut down')
  await stand(minutes(8))
  let page = await openApp()
  await page.getByText('When you ride on, this ride carries on by itself.').waitFor()
  await until(`dumpsys activity services ${PKG}`, /isForeground=true/, 'the recorder again')
  await until(NOTES, /android.title=String \(Resting\)/, 'Resting again')
  check(true, 'opened again, it goes on resting')
  await shot('3-resting')
  await lock()
  await stand(minutes(10))
  await ridesOn()
  page = await openApp()
  await page.getByRole('button', { name: 'Hold to stop recording' }).waitFor()
  await ridden(page, metres - from, 'the same ride', EVERY_S * 15)
  await noStandingGap(page)

  // At the next stop: End ride, from the notification.
  await lock()
  const arrived = metres
  await rests(17)
  shell('input keyevent KEYCODE_WAKEUP')
  shell('wm dismiss-keyguard')
  shell('input keyevent KEYCODE_HOME')
  shell('cmd statusbar expand-notifications')
  await tapOnScreen(/^End ride$/i, { inside: /^Resting$/ })
  await until(NOTES, /Open RoadKin to save the ride\./, 'the ride is over')
  for (let i = 0; i < 20 && recorderRuns(); i++) await sleep(250)
  check(!recorderRuns(), 'End ride in the notification ends it')
  page = await openApp()
  await page.getByRole('heading', { name: 'Ride stopped' }).waitFor()
  await ridden(page, arrived - from, 'to choose: Save ride', EVERY_S * 15)
  await shot('4-ended')
  await device.close()
}

if (cases.includes('walk')) {
  // Nobody walks 60 times faster, and the 3 hours must last for it: a pace of 12, or its own.
  const slower = Math.min(pace, 12)
  shell(`setprop debug.roadkin.pace ${slower}`)
  const from = await rideAndStop('A long walk during a stop')
  const stopped = metres
  await stand((17 * 60) / slower)
  await until(NOTES, /android.title=String \(Resting\)/, 'Resting in the notification')
  await go(190, 2)
  check(metres - stopped > 300, `walked ${metres - stopped} m from the stop`)
  check(recorderSaid('movingOn').length === 0, 'it still rests: no ride')
  await go(190, -2)
  await stand(20)
  check(recorderSaid('movingOn').length === 0, 'back at the vehicle it still rests')
  // Slowly through town, with a red light.
  await go(30, 6)
  await stand(20)
  await go(40, 6)
  await until(NOTES, /android.title=String \(Recording your ride\)/, 'recording again')
  const page = await openApp()
  await page.getByRole('button', { name: 'Hold to stop recording' }).waitFor()
  await ridden(page, metres - from, 'the ride, without the walk')
  const gaps = await page.locator('.record-gaps li').allTextContents()
  check(gaps.length === 0, `the walk is no gap (${gaps.join('; ') || 'none'})`)
  await shot('6-walked')
  await stopRecording(page)
  await device.close()
}

if (cases.includes('queue')) {
  // Nor does a queue creep faster: a few cars forward, then standing, and no faster than 3 m a second.
  const slower = Math.min(pace, 12)
  shell(`setprop debug.roadkin.pace ${slower}`)
  const from = await rideAndStop('A slow queue that creeps forward')
  const queued = metres
  const began = Date.now()
  while (metres - queued < 400 || Date.now() - began < (18 * 60_000) / slower) {
    await go(10, 3)
    await stand(10)
  }
  await until(NOTES, /android.title=String \(Resting\)/, 'Resting in the notification')
  check(recorderSaid('movingOn').length === 0, `crept ${metres - queued} m, and it rests`)
  await ride(45)
  await until(NOTES, /android.title=String \(Recording your ride\)/, 'recording again')
  const page = await openApp()
  await page.getByRole('button', { name: 'Hold to stop recording' }).waitFor()
  await ridden(page, metres - from, 'the ride, with every metre of the queue')
  const gaps = await page.locator('.record-gaps li').allTextContents()
  check(gaps.length === 0, `the queue is no gap (${gaps.join('; ') || 'none'})`)
  await shot('7-queued')
  await stopRecording(page)
  await device.close()
}

shell('setprop debug.roadkin.pace 1')
shell('dumpsys battery reset')
