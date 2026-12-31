/** What the emulator tests share: the phone through adb, and one line per check. */
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

export const PKG = 'lv.roadkin.app.test'
export const OUT = 'android-test-results'
mkdirSync(OUT, { recursive: true })

/** A phone that doesn't answer fails the test, naming what was asked, instead of hanging it. */
export function adb(...args: string[]) {
  try {
    return execFileSync('adb', args, { encoding: 'utf8', timeout: 180_000 })
  } catch (error) {
    if ((error as { code?: string }).code !== 'ETIMEDOUT') throw error
    throw new Error(`The phone never answered: adb ${args.join(' ')}`, { cause: error })
  }
}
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

/** What Android itself shows now, in any app: each thing's words and its middle. */
function onScreen() {
  const screen = ask(
    'rm -f /sdcard/s.xml; uiautomator dump /sdcard/s.xml >/dev/null 2>&1; cat /sdcard/s.xml || true',
  )
  return [...screen.matchAll(/<node [^>]*>/g)].flatMap(([node]) => {
    const words = [...node.matchAll(/ (?:text|content-desc)="([^"]+)"/g)].map((found) => found[1])
    const at = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node)
    if (!at || !words.length) return []
    const [left, top, right, bottom] = at.slice(1).map(Number)
    return [{ words, x: (left + right) / 2, y: (top + bottom) / 2 }]
  })
}

/**
 * Taps these words wherever they are on the screen. `inside`: a button of the notification with this
 * title, which is unfolded first if the button doesn't show.
 */
export async function tapOnScreen(
  what: RegExp,
  { shot, inside }: { shot?: () => Promise<unknown>; inside?: RegExp } = {},
) {
  let seen: ReturnType<typeof onScreen> = []
  for (let i = 0; i < 20; i++) {
    // While the screen still moves there is nothing to read yet: then again.
    await sleep(1000)
    seen = onScreen()
    const find = (words: RegExp) => seen.filter((one) => one.words.some((text) => words.test(text)))
    const [found] = find(what)
    if (found) {
      await shot?.()
      shell(`input tap ${found.x} ${found.y}`)
      return
    }
    const [title] = inside ? find(inside) : []
    // Going to the home screen can close the list just after it was opened.
    if (inside && !title) shell('cmd statusbar expand-notifications')
    const [unfold] = title
      ? find(/^Expand$/).sort((a, b) => Math.abs(a.y - title.y) - Math.abs(b.y - title.y))
      : []
    if (unfold) shell(`input tap ${unfold.x} ${unfold.y}`)
  }
  await shot?.()
  const texts = seen.map((one) => one.words.join(' / ')).join('\n  ')
  throw new Error(`Not on the screen: ${what}. There was:\n  ${texts}`)
}
