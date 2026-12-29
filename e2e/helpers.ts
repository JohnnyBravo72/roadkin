import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expectReadableOverPhotos } from './overPhotos'

/** Every language the app ships: one per src/i18n/<code>.json, English first. */
export const LANGUAGE_CODES: string[] = readdirSync(
  fileURLToPath(new URL('../src/i18n/', import.meta.url)),
)
  .filter((file) => /^[a-z]{2,3}(-[A-Za-z0-9]+)*\.json$/.test(file))
  .map((file) => file.replace(/\.json$/, ''))
  .sort((a, b) => (a === 'en' ? -1 : b === 'en' ? 1 : a.localeCompare(b)))

type Texts = { [key: string]: string | Texts }

/** A text from a language file, e.g. text('ru', 'kin.invite.create'), to find a control by name. */
export function text(code: string, key: string): string {
  const file = fileURLToPath(new URL(`../src/i18n/${code}.json`, import.meta.url))
  const found = key
    .split('.')
    .reduce<string | Texts | undefined>(
      (node, part) => (typeof node === 'object' ? node[part] : undefined),
      JSON.parse(readFileSync(file, 'utf8')) as Texts,
    )
  if (typeof found !== 'string') throw new Error(`No text ${key} in ${code}.json`)
  return found
}

/** The localStorage key the app keeps the language choice under (src/i18n/language.ts). */
export const LANGUAGE_STORAGE_KEY = 'roadkin.language'

/**
 * Starts the app in this language, as if the rider had chosen it earlier.
 * Only seeds the choice once, so switching in the app and reloading still works.
 */
export async function startInLanguage(page: Page, code: string) {
  await page.addInitScript(
    ([key, value]) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value)
    },
    [LANGUAGE_STORAGE_KEY, code] as const,
  )
}

/** No tab bar label is cut off (labels stay at 10 px: a word that doesn't fit needs rewording). */
export async function expectTabLabelsFit(page: Page) {
  const cut = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.tab__label')]
      .filter((label) => label.scrollWidth > label.clientWidth)
      .map((label) => `${label.textContent} (${label.scrollWidth}/${label.clientWidth} px)`),
  )
  expect(cut).toEqual([])
}

/** Records page errors and console errors for the rest of the test. */
export function collectErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  return errors
}

/** Home's title: "Home" for guests; once signed in, the greeting ("Hi, Anna" or "Hi!", M4). */
export const HOME_TITLE = /^(Home|Hi(, .+|!))$/

export const tabBar = (page: Page) => page.getByRole('navigation', { name: 'Main' })
/** The toast's live region (the offline bar is a second status region). */
export const toastRegion = (page: Page) => page.locator('.toast-region')
export const currentScreen = (page: Page) => page.locator('.screen')
export const sosButton = (page: Page) => page.getByRole('button', { name: 'SOS, get help' })

/** How long SOS must be held (src/components/sos/useHoldToActivate.ts). */
export const SOS_HOLD_MS = 2000

/**
 * Opens SOS the way a rider does: holds the pill with the mouse until the SOS sheet opens
 * (2 s), then lets go. Pass the pill when its label isn't English.
 */
export async function openSosByHolding(page: Page, pill: Locator = sosButton(page)) {
  const box = await pill.boundingBox()
  if (!box) throw new Error('The SOS pill is not visible')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await expect(page.locator('.sheet')).toHaveClass(/is-open/, { timeout: SOS_HOLD_MS + 3000 })
  await page.mouse.up()
}

/**
 * The SOS pill is whole inside the viewport, as the screen or sheet opens and after each control
 * has been focused and scrolled into view: focus() and scrollIntoView() scroll every scrollable
 * ancestor, so a frame that code can scroll would push SOS off the top (seen on Friends › Scan).
 * Call it last in a test: it leaves focus and scrolling changed.
 */
export async function expectSosOnScreen(page: Page) {
  const problem = await page.evaluate(() => {
    const where = () => {
      const pill = document.querySelector('button.sos')
      if (!pill) return 'no SOS pill'
      const r = pill.getBoundingClientRect()
      const whole =
        r.width > 0 &&
        r.height > 0 &&
        r.left >= 0 &&
        r.top >= 0 &&
        r.right <= window.innerWidth &&
        r.bottom <= window.innerHeight
      return whole ? null : `at ${Math.round(r.left)},${Math.round(r.top)}`
    }
    const opened = where()
    if (opened) return `as opened: SOS ${opened}`
    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        'button, a[href], input, select, textarea, [tabindex]',
      ),
    ].filter((el) => !el.closest('[inert]') && el.checkVisibility())
    for (const el of controls) {
      el.focus()
      for (const block of ['start', 'center', 'end'] as const) {
        el.scrollIntoView({ block, inline: 'nearest' })
        const after = where()
        if (after) {
          const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)
          return `after ${el.tagName.toLowerCase()} "${name}" was scrolled into view (${block}): SOS ${after}`
        }
      }
    }
    return null
  })
  expect(problem).toBeNull()
}

/** Nothing on the page or inside the current screen scrolls sideways. */
export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement
    const screen = document.querySelector('.screen')
    return {
      page: doc.scrollWidth - doc.clientWidth,
      screen: screen ? screen.scrollWidth - screen.clientWidth : 0,
    }
  })
  expect(overflow).toEqual({ page: 0, screen: 0 })
}

/**
 * Headings and buttons show every word whole: none cut off, and none broken in the middle just to
 * fit (CSS may break a word that is too long, and Russian has many). Measured with word breaking
 * switched off for a moment: every line of text must then stay inside the element's content box.
 * Only text counts, so decorations drawn outside on purpose (the SOS ring) don't.
 */
export async function expectWordsFit(page: Page) {
  await expectCardsFit(page)
  const size = page.viewportSize()!
  const problems = await tooWideWords(page)
  await resizeTo(page, LARGE_TEXT_WIDTH, size.height)
  const large = await tooWideWords(page)
  await resizeTo(page, size.width, size.height)
  expect([...problems, ...large.map((problem) => `large text: ${problem}`)]).toEqual([])
}

async function tooWideWords(page: Page) {
  return page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const out: string[] = []
    const elements = [
      ...document.querySelectorAll<HTMLElement>('h1, h2, h3, button, a.btn, .tab__label'),
    ].filter(
      (el) =>
        !el.closest('[inert]') &&
        el.checkVisibility() &&
        getComputedStyle(el).display !== 'inline' &&
        // Clipped until it has the keyboard focus (a chat message's options): not on screen.
        getComputedStyle(el).clipPath !== 'inset(50%)',
    )
    for (const el of elements) {
      const before = el.getAttribute('style')
      el.style.overflowWrap = 'normal'
      el.style.wordBreak = 'normal'
      el.style.hyphens = 'manual'

      const box = el.getBoundingClientRect()
      const css = getComputedStyle(el)
      const left = box.left + parseFloat(css.borderLeftWidth) + parseFloat(css.paddingLeft)
      const right = box.right - parseFloat(css.borderRightWidth) - parseFloat(css.paddingRight)
      let tooWide = 0
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue
        const parent = node.parentElement
        if (parent && parent !== el && getComputedStyle(parent).position === 'absolute') continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const line of range.getClientRects()) {
          tooWide = Math.max(tooWide, line.right - right, left - line.left)
        }
      }

      if (before === null) el.removeAttribute('style')
      else el.setAttribute('style', before)
      if (tooWide > 1) {
        const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)
        out.push(`${el.tagName.toLowerCase()} "${text}" ${Math.round(tooWide)} px too wide`)
      }
    }
    return out
  })
}

/**
 * A 390 px phone with everything 1.3 times larger: a phone's large-text setting enlarges the page,
 * so the app gets a narrower screen (M13 task 4).
 */
const LARGE_TEXT_WIDTH = 300

/** The phone widths every screen is checked at (project owner, 28 Dec 2026), and large text. */
const CARD_WIDTHS = [LARGE_TEXT_WIDTH, 360, 390, 412]

/**
 * The new width, once the page is laid out in it. On a busy computer it can arrive some frames after
 * setViewportSize: a check that had already scrolled to the end then stood 46 px above it.
 */
async function resizeTo(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.waitForFunction(
    (wanted) => innerWidth === wanted && document.documentElement.clientWidth === wanted,
    width,
  )
}

/**
 * Cards and buttons (28 and 29 Dec 2026), at 360, 390 and 412 px and with large text: no text or button touches a
 * card's edge or runs over it, a button's words keep clear of the button's own edges, links in cards aren't underlined unless they are inside a sentence, nothing scrolls
 * sideways, and at the end of the screen the last content is above the tab bar. Part of
 * expectWordsFit, so every screen's own test runs it in each language.
 */
export async function expectCardsFit(page: Page) {
  const size = page.viewportSize()
  if (!size) throw new Error('No viewport size')
  const problems: string[] = []
  for (const width of CARD_WIDTHS) {
    await resizeTo(page, width, size.height)
    const found = await page.evaluate(async () => {
      const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      await nextFrame()
      await nextFrame()
      const out: string[] = []
      const words = (el: Element | null) =>
        (el?.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 50)
      const shown = (el: Element) => !el.closest('[inert]') && el.checkVisibility()

      for (const card of document.querySelectorAll<HTMLElement>('.card')) {
        if (!shown(card)) continue
        const css = getComputedStyle(card)
        const box = card.getBoundingClientRect()
        const inner = {
          left: box.left + parseFloat(css.borderLeftWidth),
          right: box.right - parseFloat(css.borderRightWidth),
          top: box.top + parseFloat(css.borderTopWidth),
          bottom: box.bottom - parseFloat(css.borderBottomWidth),
        }
        const parts: { rect: DOMRect; name: string; icon?: boolean }[] = []
        const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const parent = node.parentElement
          if (!node.textContent?.trim() || !parent || !shown(parent)) continue
          if (parent.closest('.sr-only, svg') || scrolls(parent, card)) continue
          const range = document.createRange()
          range.selectNodeContents(node)
          for (const rect of range.getClientRects()) parts.push({ rect, name: words(parent) })
        }
        for (const el of card.querySelectorAll('.btn, .chip, .field, .iconbtn')) {
          if (!shown(el) || scrolls(el, card)) continue
          parts.push({
            rect: el.getBoundingClientRect(),
            name: `[${el.className}] ${words(el)}`,
            // A round button may sit in a card's corner; its own edge is the room around it.
            icon: el.matches('.iconbtn'),
          })
        }
        for (const { rect, name, icon } of parts) {
          if (rect.width === 0 || rect.height === 0) continue
          const side = Math.min(rect.left - inner.left, inner.right - rect.right)
          const end = Math.min(rect.top - inner.top, inner.bottom - rect.bottom)
          if (side < (icon ? 3.5 : 7.5) || end < 3.5)
            out.push(
              `"${name}" is ${Math.round(side)} px from the side and ${Math.round(end)} px from the top or bottom of .${card.className.replace(/\s+/g, '.')}`,
            )
        }
        for (const link of [card, ...card.querySelectorAll('a')]) {
          if (!link.matches('a') || !shown(link) || link.closest('p')) continue
          if (getComputedStyle(link).textDecorationLine.includes('underline'))
            out.push(`the link "${words(link)}" in a card is underlined`)
        }
      }

      // A button's words and icon keep clear of its own edges, whatever the language (Russian).
      for (const button of document.querySelectorAll('.btn, .chip')) {
        if (!shown(button)) continue
        const box = button.getBoundingClientRect()
        const range = document.createRange()
        const rects = [...button.querySelectorAll('.i')].map((icon) => icon.getBoundingClientRect())
        const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const parent = node.parentElement
          if (!node.textContent?.trim() || !parent || parent.closest('.sr-only, .visually-hidden'))
            continue
          range.selectNodeContents(node)
          rects.push(...range.getClientRects())
        }
        for (const rect of rects) {
          if (rect.width === 0 || rect.height === 0) continue
          const side = Math.min(rect.left - box.left, box.right - rect.right)
          const end = Math.min(rect.top - box.top, box.bottom - rect.bottom)
          if (side < 6 || end < 2)
            out.push(
              `the button "${words(button)}" has its content ${Math.round(side)} px from its side and ${Math.round(end)} px from its top or bottom`,
            )
        }
      }

      // Artwork has a box of its own: no words on top of a drawing.
      const drawings = [...document.querySelectorAll('.inner .art, .inner .pitstop-art')].filter(
        shown,
      )
      const inner = document.querySelector('.inner')
      if (drawings.length && inner) {
        const boxes = drawings.map((art) => art.getBoundingClientRect())
        const walker = document.createTreeWalker(inner, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const parent = node.parentElement
          if (!node.textContent?.trim() || !parent || !shown(parent)) continue
          if (parent.closest('.sr-only, svg, .backbar')) continue
          const range = document.createRange()
          range.selectNodeContents(node)
          for (const rect of range.getClientRects()) {
            const over = boxes.some(
              (box) =>
                Math.min(rect.right, box.right) - Math.max(rect.left, box.left) > 1 &&
                Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top) > 1,
            )
            if (over) out.push(`"${words(parent)}" stands on a drawing`)
          }
        }
      }

      /** Inside a strip that scrolls by itself (a map, a row of chips): cut at its edge on purpose. */
      function scrolls(el: Element, card: Element) {
        for (let at: Element | null = el; at && at !== card; at = at.parentElement) {
          if (/auto|scroll/.test(getComputedStyle(at).overflowX) || at.matches('.maplibregl-map'))
            return true
        }
        return false
      }

      const screen = document.querySelector<HTMLElement>('.screen')
      const doc = document.documentElement
      if (doc.scrollWidth > doc.clientWidth) out.push('the page scrolls sideways')
      if (!screen) return out
      if (screen.scrollWidth > screen.clientWidth) out.push('the screen scrolls sideways')

      const bar = document.querySelector<HTMLElement>('.tabbar:not(.is-hidden)')
      const content = screen.querySelector('.inner')
      if (bar && content && shown(content)) {
        const before = screen.scrollTop
        screen.scrollTop = screen.scrollHeight
        await nextFrame()
        const top = bar.getBoundingClientRect().top
        let last = { bottom: 0, name: '' }
        for (const el of content.querySelectorAll('*')) {
          if (!shown(el) || el.closest('.sr-only')) continue
          const { bottom, width, height } = el.getBoundingClientRect()
          if (width > 1 && height > 1 && bottom > last.bottom)
            last = { bottom, name: `${el.className} ${words(el)}` }
        }
        if (last.bottom > top) out.push(`"${last.name}" ends under the tab bar`)
        screen.scrollTop = before
      }
      return out
    })
    problems.push(...found.map((problem) => `${width} px: ${problem}`))
  }
  await resizeTo(page, size.width, size.height)
  expect(problems).toEqual([])
}

/**
 * Nothing hides behind the floating tab bar. Each control that can take the focus, focused from
 * the top of the screen as Tab or a tap on a field would, scrolls to above the bar (the screen's
 * scroll-padding-bottom); and scrolled to the end, the screen's last control (dimmed ones too)
 * sits above it. Run it on a short phone (375×667), where content runs under the bar.
 */
export async function expectNothingBehindTabBar(page: Page) {
  const hidden = await page.evaluate(async () => {
    const bar = document.querySelector<HTMLElement>('.tabbar:not(.is-hidden)')
    const screen = document.querySelector<HTMLElement>('.screen')
    if (!bar || !screen) return []
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const out: string[] = []
    const describe = (el: HTMLElement, why: string) => {
      const name = (el.getAttribute('aria-label') ?? el.textContent ?? el.id).trim()
      const bottom = Math.round(el.getBoundingClientRect().bottom)
      const barTop = Math.round(bar.getBoundingClientRect().top)
      out.push(`${el.tagName.toLowerCase()} "${name}" ${why}: ends at ${bottom}, bar at ${barTop}`)
    }
    const below = (el: HTMLElement) =>
      el.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 0.5
    const controls = [
      ...screen.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea'),
    ].filter((el) => !el.closest('[inert]') && el.checkVisibility())

    for (const el of controls.filter((c) => c.tabIndex >= 0 && !c.matches(':disabled'))) {
      screen.scrollTop = 0
      await nextFrame()
      el.focus()
      await nextFrame()
      await nextFrame()
      if (below(el)) describe(el, 'focused')
    }
    ;(document.activeElement as HTMLElement | null)?.blur()

    const last = controls.at(-1)
    if (last) {
      screen.scrollTop = screen.scrollHeight
      await nextFrame()
      await nextFrame()
      if (below(last)) describe(last, 'at the end of the screen')
    }
    screen.scrollTop = 0
    return out
  })
  expect(hidden).toEqual([])
}

/**
 * No accessibility fault axe-core can find: contrast, names, roles, heading order. In English only:
 * the languages share their markup and colours. expectTouchTargets calls it, so every screen whose
 * touch targets are checked gets it too. Text over photos, which axe
 * can't judge, is measured in overPhotos.ts; whether a name makes sense stays a check by eye.
 */
export async function expectAccessible(page: Page) {
  if ((await page.evaluate(() => document.documentElement.lang)) !== 'en') return
  // A second or two a screen: a test that walks many screens gets that time on top of its own limit.
  test.info().setTimeout(test.info().timeout + 6_000)
  const { violations } = await new AxeBuilder({ page }).analyze()
  const faults: string[] = []
  for (const { id, help, nodes } of violations) {
    for (const { target, html } of nodes) {
      // axe counts text hidden from screen readers as part of what the name must contain (a row's
      // "1" beside "Friends, 1 request"): only the rest has to be in it.
      if (id === 'label-content-name-mismatch' && (await nameHasText(page, target.join(' '))))
        continue
      faults.push(`${id} (${help}): ${html.slice(0, 200)}`)
    }
  }
  expect(faults, 'accessibility').toEqual([])
  await expectReadableOverPhotos(page)
}

function nameHasText(page: Page, selector: string): Promise<boolean> {
  return page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const copy = el.cloneNode(true) as HTMLElement
      copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove())
      const plain = (text: string | null) => (text ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
      return plain(el.getAttribute('aria-label')).includes(plain(copy.textContent))
    })
}

/**
 * Every reachable button and link has a touch target of at least 44 × 44 px: hit-testing
 * 22 px above, below, left and right of its centre must still land on the control
 * (this counts invisible hit areas such as .hit::after). Inert UI is skipped.
 */

export async function expectTouchTargets(page: Page) {
  // A sheet that is still opening or closing changes what is reachable under the check: a new
  // sheet's content shows a moment before the router marks it open (and the screen behind it
  // inert), so its dialog can already be found. Wait until it is open, or closed and emptied.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const sheet = document.querySelector('.sheet')
        return (
          !sheet ||
          sheet.classList.contains('is-open') ||
          !sheet.querySelector('.sheet__body')?.hasChildNodes()
        )
      }),
    )
    .toBe(true)
  await expectAccessible(page)
  const failures = await page.evaluate(async () => {
    const MIN = 44
    const half = MIN / 2 - 0.5
    const out: string[] = []
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const controls = [...document.querySelectorAll<HTMLElement>('button, a[href]')].filter(
      (el) =>
        !el.closest('[inert]') &&
        el.checkVisibility() &&
        // Clipped until it has the keyboard focus (a chat message's options): not a touch target.
        getComputedStyle(el).clipPath !== 'inset(50%)',
    )
    for (const el of controls) {
      // Gone meanwhile: a map's credit folds by itself after 5 s.
      if (!el.checkVisibility()) continue
      el.scrollIntoView({ block: 'center', inline: 'center' })
      // Let the screen react to the scroll first (the night strip behind SOS appears or goes
      // a frame later), so the check sees what a finger would find.
      await nextFrame()
      await nextFrame()
      const r = el.getBoundingClientRect()
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
      const probes = [
        [cx, cy - half],
        [cx, cy + half],
        [cx - half, cy],
        [cx + half, cy],
      ]
      const ok = probes.every(([x, y]) => {
        const hit = document.elementFromPoint(x, y)
        return hit !== null && el.contains(hit)
      })
      if (!ok) {
        const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim()
        out.push(
          `${el.tagName.toLowerCase()} "${name}" ${Math.round(r.width)}×${Math.round(r.height)}`,
        )
      }
    }
    return out
  })
  expect(failures).toEqual([])
}

/**
 * D70: Unbounded draws only headings and big numbers. No text in it inside the tab bar, a
 * button, a chip or a label, and none smaller than 18 px (small labels).
 */
export async function expectUnboundedOnlyLarge(page: Page) {
  const misused = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((el) =>
        [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim()),
      )
      .filter((el) => {
        const style = getComputedStyle(el)
        if (!/Unbounded/.test(style.fontFamily)) return false
        return parseFloat(style.fontSize) < 18 || el.closest('nav, button, .chip, label') !== null
      })
      .map((el) => `${el.tagName.toLowerCase()} "${el.textContent?.trim().slice(0, 30)}"`),
  )
  expect(misused).toEqual([])
}

/**
 * Waits until the current history entry is no longer an open sheet's entry
 * (React Router keeps our location state in history.state.usr).
 */
export async function expectOffSheetEntry(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const state = window.history.state as { usr?: { sheet?: string } | null } | null
        return state?.usr?.sheet ?? null
      }),
    )
    .toBeNull()
}

/** Drags the bottom sheet's handle down by `dy` px with a mouse pointer. */
export async function dragSheetHandle(page: Page, dy: number, { release = true } = {}) {
  const box = await page.locator('.sheet__handle').boundingBox()
  if (!box) throw new Error('Sheet handle is not visible')
  const x = box.x + box.width / 2
  const y = box.y + 12
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + dy, { steps: 10 })
  if (release) await page.mouse.up()
}
