import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

/**
 * Puts the first screen (src/start/) into index.html: its style with the design tokens it uses, its
 * markup, and its script with the texts of every language. So it shows as soon as the page itself
 * arrives, before the app (about half a megabyte) is downloaded. The app's stylesheet moves to the
 * end of the page: in the head it would hold the first paint back.
 */
const LANGUAGE_CODES = ['en', 'lv', 'ru'] as const
const PHOTOS = ['ride-together', 'quests', 'ride-prepared']
const SLIDES = ['rideTogether', 'quests', 'ridePrepared'] as const

const read = (path: string) => readFileSync(resolve(import.meta.dirname, '..', path), 'utf8')

type Slide = { eyebrow: string; title: string; body: string }
type Texts = {
  start: { tagline: string; opening: string; failed: string; again: string }
  intro: Record<(typeof SLIDES)[number], Slide> &
    Record<'steps' | 'step' | 'skip' | 'next' | 'start', string>
  language: { label: string; name: string }
}
const textsOf = (code: string) => JSON.parse(read(`src/i18n/${code}.json`)) as Texts

/** The tokens this style uses, and the ones those use, from tokens.css. */
export function usedTokens(css: string, tokens: string): string {
  const plain = tokens.replace(/\/\*[\s\S]*?\*\//g, '')
  const [all, narrow] = [plain.split('@media')[0], plain.split('@media')[1] ?? '']
  const values = new Map(
    [...all.split(':root[')[0].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [
      name,
      value.replace(/\s+/g, ' ').trim(),
    ]),
  )
  const used = new Set<string>()
  const add = (text: string) => {
    for (const [, name] of text.matchAll(/var\((--[\w-]+)/g)) {
      if (used.has(name)) continue
      const value = values.get(name)
      if (value === undefined) throw new Error(`Start screen: no token ${name}`)
      used.add(name)
      add(value)
    }
  }
  add(css)
  const root = [...used].map((name) => `${name}:${values.get(name)}`).join(';')
  const small = [...narrow.matchAll(/(--[\w-]+):\s*([^;]+);/g)]
    .filter(([, name]) => used.has(name))
    .map(([, name, value]) => `${name}:${value}`)
    .join(';')
  return `:root{color-scheme:dark;${root}}@media (max-width:340px){:root{${small}}}`
}

const minifyCss = (css: string) =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,])\s*/g, '$1')
    .trim()

export function startParts(options: {
  base: string
  photo: (name: string) => string
  chunk: (code: string) => string | null
  sessionKey: string
}) {
  const css = read('src/start/start.css')
  const data = {
    base: options.base,
    keys: {
      language: 'roadkin.language',
      introSeen: 'roadkin.introSeen',
      guest: 'roadkin.guest',
      session: options.sessionKey,
    },
    photos: PHOTOS.map(options.photo),
    chunks: Object.fromEntries(
      LANGUAGE_CODES.flatMap((code) => {
        const chunk = options.chunk(code)
        return chunk ? [[code, chunk]] : []
      }),
    ),
    languages: LANGUAGE_CODES.map((code) => ({ code, name: textsOf(code).language.name })),
    texts: Object.fromEntries(
      LANGUAGE_CODES.map((code) => {
        const { start, intro, language } = textsOf(code)
        return [
          code,
          {
            tagline: start.tagline,
            opening: start.opening,
            failed: start.failed,
            again: start.again,
            language: language.label,
            steps: intro.steps,
            step: intro.step,
            skip: intro.skip,
            next: intro.next,
            start: intro.start,
            slides: SLIDES.map((id) => intro[id]),
          },
        ]
      }),
    ),
  }
  const script = read('src/start/start.js')
    .replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '')
    .replace(/\n\s+/g, '\n')
    // "<" can't end the script early, whatever a text says.
    .replace('__START__', () => JSON.stringify(data).replaceAll('<', '\\u003c'))
  return {
    style: `<style>${minifyCss(usedTokens(css, read('src/styles/tokens.css')) + css)}</style>`,
    markup: read('src/start/start.html').replace(/\n\s*/g, '').trim(),
    script: `<script>${script}</script>`,
  }
}

/** Where supabase-js keeps the session: sessionStorageKey() in src/lib/supabase.ts. */
const sessionKeyFor = (url: string | undefined) =>
  url ? `sb-${new URL(url).hostname.split('.')[0]}-auth-token` : ''

export function startScreen(): Plugin {
  let base = '/'
  let sessionKey = ''
  return {
    name: 'roadkin:start-screen',
    configResolved(config) {
      base = config.base
      sessionKey = sessionKeyFor(config.env.VITE_SUPABASE_URL as string | undefined)
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        const files = Object.values(bundle ?? {})
        const built = (test: (file: (typeof files)[number]) => boolean) => {
          const file = files.find(test)
          return file ? `${base}${file.fileName}` : null
        }
        const parts = startParts({
          base,
          sessionKey,
          photo: (name) => {
            if (!bundle) return `${base}src/assets/intro/${name}.webp`
            const url = built(
              (file) => file.type === 'asset' && file.names.includes(`${name}.webp`),
            )
            if (!url) throw new Error(`Start screen: no photo ${name}`)
            return url
          },
          chunk: (code) =>
            built(
              (file) =>
                file.type === 'chunk' &&
                (file.facadeModuleId ?? '')
                  .replaceAll('\\', '/')
                  .endsWith(`/src/i18n/${code}.json`),
            ),
        })
        if (bundle && !html.includes('rel="stylesheet"')) {
          throw new Error('Start screen: no stylesheet to move')
        }
        const sheets = html.match(/[ \t]*<link rel="stylesheet"[^>]*>\n?/g) ?? []
        for (const sheet of sheets) html = html.replace(sheet, '')
        return html
          .replace('</head>', () => `  ${parts.style}\n  </head>`)
          .replace('<div id="root"></div>', (root) => `${parts.markup}${parts.script}\n    ${root}`)
          .replace('</body>', () => `${sheets.join('')}  </body>`)
      },
    },
  }
}
