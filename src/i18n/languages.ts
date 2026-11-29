import type en from './en.json'

/** The shape of a language file. en.json is the reference: every file has the same keys. */
export type Translation = typeof en

/**
 * Every *.json file in this folder is a language, named by its file: ./lv.json → 'lv'.
 * To add a language (e.g. Lithuanian), add lt.json with all keys from en.json, nothing else.
 */
const files = import.meta.glob<Translation>('./*.json', { eager: true, import: 'default' })

export const DEFAULT_LANGUAGE = 'en'

/** './lv.json' → 'lv' */
export function languageCodeFromPath(path: string): string {
  return path.replace(/^.*\//, '').replace(/\.json$/, '')
}

export const resources: Record<string, { translation: Translation }> = Object.fromEntries(
  Object.entries(files).map(([path, translation]) => [languageCodeFromPath(path), { translation }]),
)

export interface Language {
  code: string
  /** The language's own name, e.g. "Latviešu". */
  name: string
}

/** All languages: English first, then by code. */
export const LANGUAGES: Language[] = Object.keys(resources)
  .sort((a, b) => {
    if (a === DEFAULT_LANGUAGE) return -1
    if (b === DEFAULT_LANGUAGE) return 1
    return a.localeCompare(b)
  })
  .map((code) => ({ code, name: resources[code].translation.language.name }))

export const LANGUAGE_CODES: string[] = LANGUAGES.map((language) => language.code)
