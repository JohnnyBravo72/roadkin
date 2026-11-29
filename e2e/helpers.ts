import { expect, type Page } from '@playwright/test'

/** Records page errors and console errors for the rest of the test. */
export function collectErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  return errors
}

export const tabBar = (page: Page) => page.getByRole('navigation', { name: 'Main' })
export const currentScreen = (page: Page) => page.locator('.screen')
export const sosButton = (page: Page) => page.getByRole('button', { name: 'SOS, get help' })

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
 * Every reachable button and link has a touch target of at least 44 × 44 px: hit-testing
 * 22 px above, below, left and right of its centre must still land on the control
 * (this counts invisible hit areas such as .hit::after). Inert UI is skipped.
 */
export async function expectTouchTargets(page: Page) {
  const failures = await page.evaluate(() => {
    const MIN = 44
    const half = MIN / 2 - 0.5
    const out: string[] = []
    const controls = [...document.querySelectorAll<HTMLElement>('button, a[href]')].filter(
      (el) => !el.closest('[inert]') && el.checkVisibility(),
    )
    for (const el of controls) {
      el.scrollIntoView({ block: 'center', inline: 'center' })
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
