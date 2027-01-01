/**
 * A made-up rider on a made-up road, for the emulator tests that record a ride: record.ts, rest.ts.
 * Offline, with a made-up session, so it never talks to the real server.
 */
import { _android, type AndroidDevice, type Page } from '@playwright/test'
import { setTimeout as sleep } from 'node:timers/promises'
import { adb, ask, check, openLink, PKG, shell, until } from './phone.ts'

const METRES_PER_S = 15
const RIDER = '00000000-0000-4000-8000-00000000e2e1'

/** How far it has gone: straight north from the sea off Kurzeme. */
export let metres = 0
export const place = () => adb('emu', 'geo', 'fix', '20.5', String(56.5 + metres / 111_195))
export function jump(by: number) {
  metres += by
  place()
}
async function goOn(seconds: number, step: number) {
  const from = Date.now()
  for (let next = from; Date.now() - from < seconds * 1000; next += 1000) {
    jump(step)
    await sleep(Math.max(0, next + 1000 - Date.now()))
  }
}
export const ride = (seconds: number) => goOn(seconds, METRES_PER_S)
/** So many metres a second: on foot, or slowly through town. */
export const go = goOn
/** Standing still: GPS goes on saying the same place. */
export const stand = (seconds: number) => goOn(seconds, 0)

export const files = () => ask(`run-as ${PKG} ls no_backup`)
export const recorderRuns = () =>
  ask(`dumpsys activity services ${PKG}`).includes('isForeground=true')

export let device: AndroidDevice
async function thePage(): Promise<Page> {
  ;[device] = await _android.devices()
  device.setDefaultTimeout(60_000)
  const page = await (await device.webView({ pkg: PKG })).page()
  page.setDefaultTimeout(30_000)
  return page
}
/** After the phone was locked, or its page or the whole app killed: connected anew. */
export async function openApp(): Promise<Page> {
  await device.close()
  shell('input keyevent KEYCODE_WAKEUP')
  shell('wm dismiss-keyguard')
  shell(`am start -W -n ${PKG}/lv.roadkin.app.MainActivity`)
  return thePage()
}
/** Waits for the distance on screen to be what was ridden, within 5 % and its last digit. */
export async function ridden(page: Page, expected: number, what: string, missing = 0) {
  let km = NaN
  const right = () =>
    km * 1000 <= expected * 1.05 + 100 && km * 1000 >= expected * 0.95 - 100 - missing
  for (let i = 0; i < 20; i++) {
    km = Number(await page.locator('.record__km b').textContent())
    if (right()) break
    await sleep(500)
  }
  check(right(), `${what}: ${km} km on screen of ${expected / 1000} km`)
}

/** A new app with its permissions, signed in and offline, on the Ride tab. */
export async function freshApp(apk: string): Promise<Page> {
  adb('install', '-r', apk)
  shell(`pm clear ${PKG}`)
  for (const p of ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'POST_NOTIFICATIONS'])
    shell(`pm grant ${PKG} android.permission.${p}`)
  shell('settings put secure location_mode 3')
  shell('svc wifi disable')
  shell('svc data disable')
  place()
  openLink(`${PKG}://ride`)
  const page = await thePage()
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
  return page
}

/** Start ride and Start recording, until the recorder runs. */
export async function startRecording(page: Page, shot = () => Promise.resolve()) {
  await page.getByRole('button', { name: 'Start ride' }).click()
  await page.getByText('Also with the phone locked, in your pocket.').waitFor()
  await shot()
  await page.getByRole('button', { name: 'Start recording' }).click()
  await page.getByRole('button', { name: 'Hold to stop recording' }).waitFor()
  await until(`dumpsys activity services ${PKG}`, /isForeground=true/, 'the recorder')
  await sleep(3000)
}
export async function stopRecording(page: Page) {
  await page.getByRole('button', { name: 'Hold to stop recording' }).press('Enter')
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click()
}
