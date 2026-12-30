import type en from './en.json'

/** The shape of a language file. en.json is the reference: every file has the same keys. */
export type Translation = typeof en

export const DEFAULT_LANGUAGE = 'en'

export interface Language {
  code: string
  /** The language's own name, e.g. "Latviešu" (language.name in its file). */
  name: string
}

/**
 * All languages: English first, then by code. To add one (e.g. Lithuanian), add lt.json with all
 * keys from en.json, a line here, and its code in scripts/startScreen.ts; a test compares them.
 */
export const LANGUAGES: Language[] = [
  { code: 'en', name: 'English' },
  { code: 'lv', name: 'Latviešu' },
  { code: 'ru', name: 'Русский' },
]

export const LANGUAGE_CODES: string[] = LANGUAGES.map((language) => language.code)

/** Each language is a file of its own (about 50 kB zipped): a phone downloads the one it shows. */
const files = import.meta.glob<Translation>('./*.json', { import: 'default' })

export function loadTranslation(code: string): Promise<Translation> {
  return files[`./${code}.json`]()
}
