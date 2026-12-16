import { expect, test } from '@playwright/test'

test.describe('style check page (390×844)', () => {
  test('loads with no console errors and only same-origin requests', async ({ page }) => {
    const errors: string[] = []
    const external: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    page.on('request', (req) => {
      if (!req.url().startsWith('http://localhost')) external.push(req.url())
    })

    await page.goto('/style-check')
    await expect(page).toHaveTitle('RoadKin')
    await expect(page.getByRole('heading', { level: 1, name: 'Ride out tonight' })).toBeVisible()
    await page.waitForLoadState('networkidle')

    expect(errors).toEqual([])
    // Fonts are self-hosted: nothing from Google Fonts or any other origin.
    expect(external).toEqual([])
  })

  test('the two self-hosted fonts load, Cyrillic included (D70)', async ({ page }) => {
    // The browser lists only the first 250 files a page loads, and the dev server serves every
    // source file on its own: without this the last ones, the Cyrillic fonts, go missing.
    await page.addInitScript(() => performance.setResourceTimingBufferSize(5000))
    await page.goto('/style-check')
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready
      const families = new Set<string>()
      const files = new Set<string>()
      document.fonts.forEach((f) => {
        if (f.status === 'loaded') families.add(f.family.replace(/["']/g, ''))
      })
      for (const entry of performance.getEntriesByType('resource')) {
        const file = /\/([a-z-]+)-wght-normal[^/]*\.woff2/.exec(entry.name)?.[1]
        if (file) files.add(file)
      }
      return { families: [...families].sort(), files: [...files].sort() }
    })

    expect(loaded.families).toEqual(['Onest Variable', 'Unbounded Variable'])
    // The Cyrillic glyph check line pulls in both fonts' Cyrillic files.
    expect(loaded.files).toEqual(expect.arrayContaining(['onest-cyrillic', 'unbounded-cyrillic']))
  })

  test('display heading uses Unbounded at 40 px, as written; body text Onest with tabular figures', async ({
    page,
  }) => {
    await page.goto('/style-check')
    const h1 = page.getByRole('heading', { level: 1 })
    await expect(h1).toHaveCSS('font-size', '40px')
    await expect(h1).toHaveCSS('font-weight', '700')
    await expect(h1).toHaveCSS('text-transform', 'none')
    expect(await h1.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(
      /^"?Unbounded Variable/,
    )
    const figures = await page.evaluate(() => ({
      body: getComputedStyle(document.body).fontFamily,
      text: getComputedStyle(document.body).fontVariantNumeric,
      num: getComputedStyle(document.querySelector('.num')!).fontVariantNumeric,
    }))
    expect(figures.body).toMatch(/^"?Onest Variable/)
    // Tabular figures for km, times and counts; running text keeps proportional ones.
    expect(figures.num).toBe('tabular-nums')
    expect(figures.text).toBe('normal')
  })

  test('Unbounded never draws the tab bar, buttons, chips or small labels (D70)', async ({
    page,
  }) => {
    await page.goto('/style-check')
    const inUnbounded = await page.evaluate(() =>
      [...document.querySelectorAll('nav, nav *, button, button *, .chip, .eyebrow, label, small')]
        .filter((el) => /Unbounded/.test(getComputedStyle(el).fontFamily))
        .map((el) => el.outerHTML.slice(0, 80)),
    )
    expect(inUnbounded).toEqual([])
  })

  test('no horizontal overflow at phone width', async ({ page }) => {
    await page.goto('/style-check')
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }))
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
  })

  test('every button has a touch target of at least 44 px', async ({ page }) => {
    await page.goto('/style-check')
    const buttons = page.getByRole('button')
    const count = await buttons.count()
    expect(count).toBeGreaterThan(0)

    for (let i = 0; i < count; i++) {
      const button = buttons.nth(i)
      await button.scrollIntoViewIfNeeded()
      // Probe 22 px above and below the centre: the hit area (including a .hit
      // pseudo-element) must still belong to this button.
      const ok = await button.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const cx = r.left + r.width / 2
        const cy = r.top + r.height / 2
        const half = 44 / 2 - 0.5
        const probes = [
          [cx, cy - half],
          [cx, cy + half],
          [r.left + r.width / 2 - Math.min(half, r.width / 2 - 0.5), cy],
          [r.left + r.width / 2 + Math.min(half, r.width / 2 - 0.5), cy],
        ]
        return (
          r.width >= 44 && probes.every(([x, y]) => el.contains(document.elementFromPoint(x, y)))
        )
      })
      expect(ok, `button ${await button.textContent()} touch target`).toBe(true)
    }
  })

  test('chip press toggles the pressed style', async ({ page }) => {
    await page.goto('/style-check')
    const chip = page.getByRole('button', { name: 'Chill' })
    await chip.tap()
    await expect(chip).toHaveAttribute('aria-pressed', 'true')
    await expect(chip).toHaveCSS('background-color', 'rgb(244, 235, 221)')
  })

  test('full-page screenshot for comparison with the prototype', async ({ page }, testInfo) => {
    await page.goto('/style-check')
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: testInfo.outputPath('style-check.png'), fullPage: true })
  })
})
