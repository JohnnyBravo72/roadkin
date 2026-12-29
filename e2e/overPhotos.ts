import { expect, test, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'

/**
 * Text over a picture stays readable whatever the picture: every photo a rider, a partner or an
 * admin can choose is made pure white, the worst case for our light text; the app's own pictures
 * (Sign in, the intro) stay as they are. The contrast is measured on the screen's own pixels with
 * the text hidden. axe-core can't judge this. WCAG AA: 4.5 to 1, large text and
 * icons 3 to 1.
 */
async function textOverPhotos(page: Page): Promise<string[]> {
  const count = await page.evaluate(() => {
    const shown = [...document.querySelectorAll<HTMLImageElement>('img, video')]
    for (const el of shown) {
      const own = el.tagName === 'VIDEO' || el.src.startsWith(`${location.origin}/`)
      if (!own) el.setAttribute('data-any-photo', '')
    }
    const pictures = shown
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
    const over = (r: DOMRect) =>
      pictures.some(
        (p) => r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top,
      )
    let n = 0
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    const marked = new Set<Element>()
    while (walker.nextNode()) {
      const el = walker.currentNode.parentElement
      // The wordmark is a logo, which WCAG exempts.
      if (el?.closest('.brand-row__wordmark')) continue
      if (!el || marked.has(el) || !walker.currentNode.textContent?.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(walker.currentNode)
      if ([...range.getClientRects()].some(over)) marked.add(el)
    }
    for (const svg of document.querySelectorAll('button svg, a[href] svg')) {
      // An icon beside a text says nothing the text doesn't.
      if (svg.closest('button, a')?.textContent?.trim()) continue
      const box = svg.getBoundingClientRect()
      // A drawing that fills a card isn't an icon.
      if (box.width > 0 && box.width <= 32 && over(box)) marked.add(svg)
    }
    for (const el of marked) el.setAttribute('data-over-photo', String(n++))
    return n
  })
  const faults: string[] = []
  if (count === 0) return faults

  const style = await page.addStyleTag({
    content: `
      [data-any-photo] { background: #000 !important; filter: brightness(0) invert(1) !important; }
      .is-measured, .is-measured * { transition: none !important; }
      .is-measured { color: transparent !important; text-shadow: none !important; }
      svg.is-measured { stroke: transparent !important; fill: transparent !important; }`,
  })
  for (let i = 0; i < count; i++) {
    const spot = await page.evaluate((n) => {
      const el = document.querySelector<HTMLElement>(`[data-over-photo="${n}"]`)
      if (!el) return null
      el.scrollIntoView({ block: 'center', behavior: 'instant' })
      const css = getComputedStyle(el)
      if (css.visibility === 'hidden' || Number(css.opacity) === 0) return null
      const icon = el instanceof SVGElement
      let rects: DOMRect[] = []
      if (icon) rects = [(el as Element).getBoundingClientRect()]
      else
        for (const node of el.childNodes) {
          if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue
          const range = document.createRange()
          range.selectNodeContents(node)
          rects.push(...range.getClientRects())
        }
      const lines = rects
        .filter((r) => r.width > 2 && r.height > 2)
        .filter((r) => {
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
          return hit !== null && (el.contains(hit) || hit.contains(el))
        })
        // The line's box is taller than its letters.
        .map((r) => ({ x: r.x, y: r.y + r.height * 0.18, w: r.width, h: r.height * 0.64 }))
        // An icon may sit on its own disc: not the corners around it.
        .map((r) => (icon ? { ...r, x: r.x + r.w * 0.18, w: r.w * 0.64 } : r))
      const size = parseFloat(css.fontSize)
      const large = icon || size >= 24 || (size >= 18.66 && Number(css.fontWeight) >= 700)
      const colour = css.color
      el.classList.add('is-measured')
      const name = icon ? `icon in ${el.parentElement?.outerHTML.slice(0, 90)}` : el.textContent
      return {
        lines,
        large,
        colour,
        name: `${name?.trim().slice(0, 90)} (${el.getAttribute('class')})`,
      }
    }, i)
    if (!spot || spot.lines.length === 0) continue
    // Drawn without it: an icon from the sprite takes a frame longer than text.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    )
    const shot = (await page.screenshot({ scale: 'css', animations: 'disabled' })).toString(
      'base64',
    )
    const worst = await page.evaluate(
      async ({ shot, lines, colour }) => {
        const bytes = Uint8Array.from(atob(shot), (c) => c.charCodeAt(0))
        const picture = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
        const canvas = new OffscreenCanvas(picture.width, picture.height)
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(picture, 0, 0)
        const light = (r: number, g: number, b: number) => {
          const [x, y, z] = [r, g, b].map((v) => {
            const c = v / 255
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
          })
          return 0.2126 * x! + 0.7152 * y! + 0.0722 * z!
        }
        const [r, g, b, a = 1] = colour.match(/[\d.]+/g)!.map(Number)
        let worst = Infinity
        for (const { x, y, w, h } of lines) {
          const left = Math.max(0, Math.round(x))
          const top = Math.max(0, Math.round(y))
          const width = Math.min(picture.width - left, Math.round(w))
          const height = Math.min(picture.height - top, Math.round(h))
          if (width <= 0 || height <= 0) continue
          const { data } = ctx.getImageData(left, top, width, height)
          const ratios: number[] = []
          for (let p = 0; p < data.length; p += 4) {
            const [br, bg, bb] = [data[p]!, data[p + 1]!, data[p + 2]!]
            const mix = (front: number, back: number) => front * a + back * (1 - a)
            const text = light(mix(r!, br), mix(g!, bg), mix(b!, bb))
            const back = light(br, bg, bb)
            ratios.push((Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05))
          }
          ratios.sort((m, n) => m - n)
          worst = Math.min(worst, ratios[Math.floor(ratios.length * 0.05)]!)
        }
        return worst
      },
      { shot, lines: spot.lines, colour: spot.colour },
    )
    await page.evaluate(
      (n) => document.querySelector(`[data-over-photo="${n}"]`)?.classList.remove('is-measured'),
      i,
    )
    const needed = spot.large ? 3 : 4.5
    if (worst >= needed) continue
    faults.push(`${worst.toFixed(1)} of ${needed}: ${spot.name}`)
    writeFileSync(test.info().outputPath(`over-photo-${faults.length}.png`), shot, 'base64')
  }
  await style.evaluate((el) => (el as HTMLElement).remove())
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('[data-over-photo], [data-any-photo]')) {
      el.removeAttribute('data-over-photo')
      el.removeAttribute('data-any-photo')
    }
    for (const el of document.querySelectorAll('.screen')) el.scrollTop = 0
  })
  return faults
}

export async function expectReadableOverPhotos(page: Page) {
  expect(await textOverPhotos(page), 'contrast of text over photos').toEqual([])
}
