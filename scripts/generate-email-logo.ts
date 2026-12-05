/**
 * Draws the logo for the auth emails (supabase/templates/*.html) into public/email/
 * (npm run email-logo). Re-run after changing the logo or the brand colours; commit the result.
 *
 * Emails can't use web fonts, so the wordmark is part of the picture: the app icon and ROADKIN in
 * Big Shoulders, as the app's BrandRow draws it, on --night (the colour of the emails' header
 * band, so the edges never show), at 3× for sharp phone screens. GitHub Pages serves it from
 * main; check_templates.go checks that the templates show it at this picture's proportions.
 */
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const ICON = 'prototype/img/logo.png'
const FONT =
  'node_modules/@fontsource-variable/big-shoulders-display/files/big-shoulders-display-latin-wght-normal.woff2'
const OUT = 'public/email/roadkin-logo.png'
const SCALE = 3
const HEIGHT = 48 // CSS pixels, as the templates show it

/** The colours come from tokens.css, the only file with raw colour values. */
const tokens = await readFile('src/styles/tokens.css', 'utf8')
function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6});`).exec(tokens)
  if (!match) throw new Error(`tokens.css has no --${name}`)
  return match[1]
}

const dataUrl = async (path: string, type: string) =>
  `data:${type};base64,${(await readFile(path)).toString('base64')}`

const icon = await dataUrl(ICON, 'image/png')
const font = await dataUrl(FONT, 'font/woff2')

function page(width?: number): string {
  return `<!doctype html>
<style>
  @font-face { font-family: Wordmark; font-weight: 100 900; src: url(${font}) format('woff2'); }
  body { margin: 0; }
  #logo {
    display: inline-flex; align-items: center; gap: 12px; box-sizing: border-box;
    height: ${HEIGHT}px; ${width ? `width: ${width}px;` : ''} padding-right: 2px;
    background: ${token('night')};
  }
  #logo img { width: ${HEIGHT}px; height: ${HEIGHT}px; display: block; }
  #logo span {
    font-family: Wordmark; font-weight: 900; font-size: 30px; line-height: 1;
    letter-spacing: 0.06em; color: ${token('paper')};
  }
  #logo b { font-weight: inherit; color: ${token('accent')}; }
</style>
<div id="logo"><img src="${icon}" alt=""><span>ROAD<b>KIN</b></span></div>`
}

const browser = await chromium.launch()
try {
  const context = await browser.newContext({ deviceScaleFactor: SCALE })
  const tab = await context.newPage()
  await tab.setContent(page())
  await tab.evaluate('document.fonts.ready')
  const box = await tab.locator('#logo').boundingBox()
  if (!box) throw new Error('the logo did not render')
  // A whole number of CSS pixels, so the picture is exactly 3× what the templates show.
  const width = Math.ceil(box.width)
  await tab.setContent(page(width))
  await tab.evaluate('document.fonts.ready')
  await mkdir('public/email', { recursive: true })
  await tab.locator('#logo').screenshot({ path: OUT })
  console.log(`${OUT}: ${width}×${HEIGHT} CSS px, ${width * SCALE}×${HEIGHT * SCALE} pixels`)
} finally {
  await browser.close()
}
