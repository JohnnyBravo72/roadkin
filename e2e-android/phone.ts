/** What the emulator tests share: the phone through adb, and one line per check. */
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

export const PKG = 'lv.roadkin.app.test'
export const OUT = 'android-test-results'
mkdirSync(OUT, { recursive: true })

export const adb = (...args: string[]) => execFileSync('adb', args, { encoding: 'utf8' })
export const shell = (command: string) => adb('shell', command)

/** Asks the phone something. adb's connection can drop halfway through an answer: then once more. */
export function ask(question: string) {
  try {
    return shell(question)
  } catch (error) {
    if ((error as { status?: number }).status !== 255) throw error
    console.log(`Asked again: ${question}`)
    adb('wait-for-device')
    return shell(question)
  }
}

export function check(ok: boolean, what: string) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`)
  if (!ok) process.exitCode = 1
}

/** Waits until the phone itself says so: what adb asks for can take it a moment, or be refused. */
export async function until(command: string, answer: RegExp, what: string) {
  for (let i = 0; i < 40; i++) {
    if (answer.test(ask(command))) return
    await sleep(250)
  }
  throw new Error(`The phone never got there: ${what}`)
}

/** Opens a link in the app, as a tap on it elsewhere does. */
export const openLink = (link: string) =>
  shell(`am start -W -a android.intent.action.VIEW -d '${link}' -p ${PKG}`)
