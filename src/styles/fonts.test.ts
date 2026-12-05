import bigShouldersDisplay from '@fontsource-variable/big-shoulders-display?raw'
import instrumentSans from '@fontsource-variable/instrument-sans?raw'
import inter from '@fontsource-variable/inter?raw'
import jetbrainsMono from '@fontsource-variable/jetbrains-mono?raw'
import oswald from '@fontsource-variable/oswald?raw'
import { describe, expect, it } from 'vitest'
import { resources } from '../i18n/languages'
import { PRECACHED_FONTS } from '../pwa/pwaOptions'
import fontsCss from './fonts.css?raw'
import tokens from './tokens.css?raw'

/**
 * Every character of every language file must have a font file in the offline shell, in each
 * font stack that language uses (tokens.css: --f-display, --f-body, --f-mono, and a language's
 * own `:root:lang(xx)` block). Otherwise that text would fall back to a system font offline, or
 * mix two fonts in one line. A new language, a new font or a stray character fails here.
 */

/** The CSS of every font package fonts.css imports: one @font-face per subset. */
const PACKAGES: Record<string, string> = {
  'big-shoulders-display': bigShouldersDisplay,
  'instrument-sans': instrumentSans,
  inter,
  'jetbrains-mono': jetbrainsMono,
  oswald,
}

interface FontFile {
  family: string
  /** e.g. oswald-cyrillic-wght-normal.woff2 */
  file: string
  ranges: Array<[number, number]>
}

function parseFaces(css: string): FontFile[] {
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body]) => {
    const family = /font-family:\s*'([^']+)'/.exec(body)?.[1] ?? ''
    const file = /url\(\.\/files\/([^)]+)\)/.exec(body)?.[1] ?? ''
    const ranges = (/unicode-range:\s*([^;]+);/.exec(body)?.[1] ?? '').split(',').map((range) => {
      const [from, to = from] = range.trim().replace(/^U\+/i, '').split('-')
      return [parseInt(from, 16), parseInt(to, 16)] as [number, number]
    })
    return { family, file, ranges }
  })
}

const FACES = Object.values(PACKAGES).flatMap(parseFaces)

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** '**\/{a,b}-latin-wght-normal-*.woff2' → a RegExp for a built file name. */
function globToRegExp(glob: string): RegExp {
  const source = glob
    .replace(/^\*\*\//, '')
    .split(/(\{[^}]*\}|\*)/)
    .map((part) => {
      if (part === '*') return '[^/]*'
      if (part.startsWith('{'))
        return `(?:${part.slice(1, -1).split(',').map(escapeRegExp).join('|')})`
      return escapeRegExp(part)
    })
    .join('')
  return new RegExp(`^${source}$`)
}

const PRECACHE = PRECACHED_FONTS.map(globToRegExp)

/** Vite adds a content hash: oswald-latin-wght-normal.woff2 → oswald-latin-wght-normal-<hash>.woff2 */
const isPrecached = (file: string) => {
  const built = file.replace(/\.woff2$/, '-B4xQ9z1k.woff2')
  return PRECACHE.some((pattern) => pattern.test(built))
}

/** Characters no offline font file of this family can draw. */
function missingCharacters(family: string, characters: Iterable<string>): string[] {
  const files = FACES.filter((face) => face.family === family && isPrecached(face.file))
  return [...characters].filter((character) => {
    const code = character.codePointAt(0) ?? 0
    return !files.some((face) => face.ranges.some(([from, to]) => code >= from && code <= to))
  })
}

type Stack = 'display' | 'body' | 'mono'

/** The first family of each stack declared in a block of CSS. */
function firstFamilies(block: string): Partial<Record<Stack, string>> {
  return Object.fromEntries(
    [...block.matchAll(/--f-(display|body|mono):\s*'([^']+)'/g)].map(([, stack, family]) => [
      stack,
      family,
    ]),
  )
}

const ROOT = firstFamilies(/(?:^|\n):root\s*\{([\s\S]*?)\n\}/.exec(tokens)?.[1] ?? '')
const BY_LANGUAGE: Record<string, Partial<Record<Stack, string>>> = Object.fromEntries(
  [...tokens.matchAll(/:root:lang\(([a-z-]+)\)\s*\{([\s\S]*?)\n\}/g)].map(([, code, block]) => [
    code,
    firstFamilies(block),
  ]),
)

/** The font each stack uses for a language. */
function fontsFor(code: string): Record<Stack, string> {
  return { ...ROOT, ...BY_LANGUAGE[code] } as Record<Stack, string>
}

type Tree = { [key: string]: string | Tree }
const texts = (tree: Tree): string[] =>
  Object.values(tree).flatMap((value) => (typeof value === 'string' ? [value] : texts(value)))

/** Every character a language file shows, without whitespace. */
function charactersOf(code: string): Set<string> {
  const all = texts(resources[code].translation as unknown as Tree).join('')
  return new Set([...all].filter((character) => !/\s/.test(character)))
}

const show = (characters: string[]) =>
  characters.map((c) => `${c} U+${(c.codePointAt(0) ?? 0).toString(16).toUpperCase()}`)

describe('the font check itself', () => {
  it('knows that Big Shoulders Display has no Cyrillic, and Oswald has', () => {
    expect(missingCharacters('Big Shoulders Display Variable', ['Ж', 'A'])).toEqual(['Ж'])
    expect(missingCharacters('Oswald Variable', ['Ж', 'A'])).toEqual([])
  })

  it('counts only files that are in the offline shell', () => {
    // Oswald's Vietnamese file exists but is not precached.
    expect(missingCharacters('Oswald Variable', ['ạ'])).toEqual(['ạ'])
  })
})

describe('self-hosted fonts', () => {
  it('fonts.css imports exactly the font packages checked here', () => {
    const imported = [...fontsCss.matchAll(/@import '@fontsource-variable\/([^']+)'/g)]
      .map(([, name]) => name)
      .sort()
    expect(imported).toEqual(Object.keys(PACKAGES).sort())
  })

  it('every family in a font stack is one of those packages', () => {
    const families = new Set(FACES.map((face) => face.family))
    const used = [ROOT, ...Object.values(BY_LANGUAGE)].flatMap((stacks) => Object.values(stacks))
    expect(used.filter((family) => !families.has(family))).toEqual([])
  })
})

describe.each(Object.keys(resources))('%s.json', (code) => {
  const characters = charactersOf(code)
  const fonts = fontsFor(code)

  it.each(['display', 'body', 'mono'] as const)(
    'has an offline %s font for every character',
    (stack) => {
      expect(show(missingCharacters(fonts[stack], characters))).toEqual([])
    },
  )
})

describe('Russian', () => {
  it('uses Oswald and Inter for every character, never two fonts in one line', () => {
    expect(fontsFor('ru')).toEqual({
      display: 'Oswald Variable',
      body: 'Inter Variable',
      mono: 'JetBrains Mono Variable',
    })
  })
})
