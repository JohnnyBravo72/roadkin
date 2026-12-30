import onestPackage from '@fontsource-variable/onest?raw'
import unboundedPackage from '@fontsource-variable/unbounded?raw'
import { describe, expect, it } from 'vitest'
import { resources } from '../test/translations'
import { PRECACHED_FONTS } from '../pwa/pwaOptions'
import fontsCss from './fonts.css?raw'
import tokens from './tokens.css?raw'

/**
 * The app's fonts (D70): Unbounded and Onest, self-hosted, three subsets each (fonts.css). Every
 * character of every language file must have a font file in the offline shell, in each font
 * stack that language uses (tokens.css: --f-display, --f-body, and any `:root:lang(xx)` block).
 * Otherwise that text would fall back to a system font offline, or mix two fonts in one line. A
 * new language, a new font or a stray character fails here.
 */

/** Each package's own CSS: one @font-face per subset, with its unicode-range. */
const PACKAGES: Record<string, string> = {
  unbounded: unboundedPackage,
  onest: onestPackage,
}

/** The subsets the app ships (D70). */
const SUBSETS = ['cyrillic', 'latin', 'latin-ext']

interface FontFile {
  family: string
  /** e.g. onest-cyrillic-wght-normal.woff2 */
  file: string
  /** e.g. onest, from the file's package */
  pkg: string
  range: string
  ranges: Array<[number, number]>
}

const normalizeRange = (range: string) => range.replace(/\s+/g, '').toUpperCase()

function parseFaces(css: string): FontFile[] {
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body]) => {
    const family = /font-family:\s*'([^']+)'/.exec(body)?.[1] ?? ''
    const url = /url\('?([^')]+)'?\)/.exec(body)?.[1] ?? ''
    const file = url.split('/').at(-1) ?? ''
    const pkg = /@fontsource-variable\/([^/]+)\//.exec(url)?.[1] ?? file.split('-')[0]
    const range = normalizeRange(/unicode-range:\s*([^;]+);/.exec(body)?.[1] ?? '')
    const ranges = range.split(',').map((part) => {
      const [from, to = from] = part.replace(/^U\+/i, '').split('-')
      return [parseInt(from, 16), parseInt(to, 16)] as [number, number]
    })
    return { family, file, pkg, range, ranges }
  })
}

/** What the app declares itself. */
const FACES = parseFaces(fontsCss)

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** '**\/{a,b}-{x,y}-wght-normal-*.woff2' → a RegExp for a built file name. */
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

/** Vite adds a content hash: onest-latin-wght-normal.woff2 → onest-latin-wght-normal-<hash>.woff2 */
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

type Stack = 'display' | 'body'

/** The first family of each stack declared in a block of CSS. */
function firstFamilies(block: string): Partial<Record<Stack, string>> {
  return Object.fromEntries(
    [...block.matchAll(/--f-(display|body):\s*'([^']+)'/g)].map(([, stack, family]) => [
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
  it('knows what a subset covers', () => {
    expect(missingCharacters('Onest Variable', ['Ж', 'ā', 'A'])).toEqual([])
    // Vietnamese isn't shipped.
    expect(missingCharacters('Onest Variable', ['ạ'])).toEqual(['ạ'])
  })
})

describe('self-hosted fonts (D70)', () => {
  it('declares two families, Unbounded and Onest', () => {
    expect([...new Set(FACES.map((face) => face.family))].sort()).toEqual([
      'Onest Variable',
      'Unbounded Variable',
    ])
  })

  it('ships only the Latin, Latin Extended and Cyrillic subsets of each', () => {
    for (const pkg of Object.keys(PACKAGES)) {
      const subsets = FACES.filter((face) => face.pkg === pkg)
        .map((face) => face.file.replace(`${pkg}-`, '').replace('-wght-normal.woff2', ''))
        .sort()
      expect(subsets, pkg).toEqual(SUBSETS)
    }
  })

  it("points at the packages' own files, with their own unicode-ranges", () => {
    for (const face of FACES) {
      const own = parseFaces(PACKAGES[face.pkg] ?? '').find((f) => f.file === face.file)
      expect(own, face.file).toBeDefined()
      expect(face.range, face.file).toBe(own?.range)
      expect(face.family, face.file).toBe(own?.family)
    }
  })

  it('keeps every shipped file in the offline shell', () => {
    expect(FACES.filter((face) => !isPrecached(face.file)).map((face) => face.file)).toEqual([])
  })

  it('uses only these families in the font stacks', () => {
    const families = new Set(FACES.map((face) => face.family))
    const used = [ROOT, ...Object.values(BY_LANGUAGE)].flatMap((stacks) => Object.values(stacks))
    expect(used.filter((family) => !families.has(family))).toEqual([])
    expect(ROOT).toEqual({ display: 'Unbounded Variable', body: 'Onest Variable' })
  })
})

describe.each(Object.keys(resources))('%s.json', (code) => {
  const characters = charactersOf(code)
  const fonts = fontsFor(code)

  it.each(['display', 'body'] as const)('has an offline %s font for every character', (stack) => {
    expect(show(missingCharacters(fonts[stack], characters))).toEqual([])
  })
})

describe('Russian', () => {
  it('uses the same two fonts as English and Latvian, for every character', () => {
    expect(fontsFor('ru')).toEqual(fontsFor('en'))
    expect(fontsFor('lv')).toEqual(fontsFor('en'))
  })
})
