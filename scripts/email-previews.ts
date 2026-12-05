/**
 * Screenshots of the auth emails, to review a change before it goes on the Supabase dashboard
 * (supabase/templates/README.md). Render the emails with Go first, then take the pictures:
 *
 *   go run supabase/templates/check_templates.go -out test-results/email-previews/html
 *   npm run email-previews
 *
 * Writes into test-results/email-previews/: light.png, dark.png and images-off.png (every email
 * in EN, LV and RU at phone width, under its subject) and desktop.png (a wide window). Dark is
 * what mail apps that follow the email's own dark colours show (Apple Mail, for one). The logo
 * comes from public/email/, as GitHub Pages serves it once it is on main.
 */
import { readFile } from 'node:fs/promises'
import { chromium, type Browser } from '@playwright/test'

const DIR = 'test-results/email-previews'
const LOGO_URL = 'https://johnnybravo72.github.io/roadkin/email/roadkin-logo.png'
const LOGO_FILE = 'public/email/roadkin-logo.png'
const KINDS: Array<[file: string, title: string]> = [
  ['magic_link', 'Sign-in code (Magic link or OTP)'],
  ['confirmation', 'Sign-up code (Confirm sign up)'],
  ['recovery', 'Password reset (Reset password)'],
]
const LANGUAGES = ['en', 'lv', 'ru']
const PHONE = 390
const GAP = 24

const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')

async function cell(kind: string, title: string, lang: string, width: number): Promise<string> {
  const html = await readFile(`${DIR}/html/${kind}-${lang}.html`, 'utf8')
  const subject = await readFile(`${DIR}/html/${kind}-${lang}.subject.txt`, 'utf8')
  return `<figure>
  <figcaption><b>${escape(title)} · ${lang.toUpperCase()}</b>Subject: ${escape(subject)}</figcaption>
  <iframe style="width:${width}px" srcdoc="${escape(html)}"></iframe>
</figure>`
}

/** A sheet of emails in columns, in the page's own system colours (no raw colour values). */
function sheet(cells: string[], columns: number, width: number): string {
  return `<!doctype html><meta charset="utf-8">
<style>
  body { margin: 0; padding: ${GAP}px; background: Canvas; color: CanvasText;
         font: 14px/1.4 system-ui, sans-serif; }
  main { display: grid; grid-template-columns: repeat(${columns}, ${width}px); gap: 40px ${GAP}px; }
  figure { margin: 0; }
  figcaption { margin-bottom: 8px; }
  figcaption b { display: block; }
  iframe { display: block; border: 1px solid GrayText; }
</style>
<main>${cells.join('\n')}</main>`
}

async function shoot(
  browser: Browser,
  name: string,
  html: string,
  pageWidth: number,
  options: { dark?: boolean; imagesOff?: boolean } = {},
) {
  const context = await browser.newContext({
    // Low, so the full-page screenshot ends where the emails do.
    viewport: { width: pageWidth, height: 200 },
    deviceScaleFactor: 2,
    colorScheme: options.dark ? 'dark' : 'light',
  })
  await context.route(LOGO_URL, (route) =>
    options.imagesOff
      ? route.abort('blockedbyclient')
      : route.fulfill({ path: LOGO_FILE, contentType: 'image/png' }),
  )
  const page = await context.newPage()
  await page.setContent(html) // waits for every email and its logo to load
  // Each email at its full height, so nothing scrolls inside the frames.
  await page.evaluate(`(() => {
    for (const frame of document.querySelectorAll('iframe')) {
      frame.style.height = frame.contentDocument.documentElement.scrollHeight + 'px'
    }
  })()`)
  await page.screenshot({ path: `${DIR}/${name}.png`, fullPage: true })
  await context.close()
  console.log(`${DIR}/${name}.png`)
}

const phoneCells: string[] = []
for (const [kind, title] of KINDS) {
  for (const lang of LANGUAGES) phoneCells.push(await cell(kind, title, lang, PHONE))
}
const phoneSheet = sheet(phoneCells, LANGUAGES.length, PHONE)
const phoneWidth = 2 * GAP + LANGUAGES.length * PHONE + (LANGUAGES.length - 1) * GAP
const desktopSheet = sheet([await cell(KINDS[0][0], KINDS[0][1], 'en', 800)], 1, 800)

const browser = await chromium.launch()
try {
  await shoot(browser, 'light', phoneSheet, phoneWidth)
  await shoot(browser, 'dark', phoneSheet, phoneWidth, { dark: true })
  await shoot(browser, 'images-off', phoneSheet, phoneWidth, { imagesOff: true })
  await shoot(browser, 'desktop', desktopSheet, 800 + 2 * GAP)
} finally {
  await browser.close()
}
