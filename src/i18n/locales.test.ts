import { describe, expect, it } from 'vitest'
import { DEFAULT_LANGUAGE, resources } from './languages'

/**
 * Every language file must match en.json key for key. Adding a language (lt.json, et.json,
 * ru.json …) runs all of these checks for it automatically.
 */

type Tree = { [key: string]: string | Tree }

/** { a: { b: 'x' } } → Map { 'a.b' => 'x' } */
function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>()
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') out.set(path, value)
    else for (const [k, v] of flatten(value, path)) out.set(k, v)
  }
  return out
}

/** i18next plural keys end in a CLDR category: count_one, count_other, count_few … */
const PLURAL = /_(zero|one|two|few|many|other)$/
const baseKey = (key: string) => key.replace(PLURAL, '')

/** {{name}} placeholders and $t(nested.key) references in a text, sorted. */
function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{\s*([^}\s,]+)[^}]*\}\}|\$t\(([^)]+)\)/g)]
    .map((m) => m[1] ?? `$t(${m[2]})`)
    .sort()
}

interface LocaleProblems {
  missing: string[]
  extra: string[]
  empty: string[]
  placeholderMismatch: string[]
  missingPluralForms: string[]
}

/** Compares a language file with the reference (English) file. */
function compareToReference(reference: Tree, other: Tree, code: string): LocaleProblems {
  const ref = flatten(reference)
  const lang = flatten(other)
  const refBases = new Set([...ref.keys()].map(baseKey))
  const langBases = new Set([...lang.keys()].map(baseKey))
  const pluralBases = new Set([...ref.keys()].filter((k) => PLURAL.test(k)).map(baseKey))
  const categories = new Intl.PluralRules(code).resolvedOptions().pluralCategories

  const missingPluralForms: string[] = []
  for (const base of pluralBases) {
    if (!langBases.has(base)) continue // already reported as missing
    for (const category of categories) {
      if (!lang.has(`${base}_${category}`)) missingPluralForms.push(`${base}_${category}`)
    }
  }

  const placeholderMismatch = [...lang.entries()]
    .filter(([key, text]) => {
      const refText = ref.get(key) ?? ref.get(`${baseKey(key)}_other`)
      return refText !== undefined && placeholders(text).join() !== placeholders(refText).join()
    })
    .map(([key]) => key)

  return {
    missing: [...refBases].filter((k) => !langBases.has(k)).sort(),
    extra: [...langBases].filter((k) => !refBases.has(k)).sort(),
    empty: [...lang.entries()].filter(([, text]) => text.trim() === '').map(([k]) => k),
    placeholderMismatch,
    missingPluralForms: missingPluralForms.sort(),
  }
}

const NO_PROBLEMS: LocaleProblems = {
  missing: [],
  extra: [],
  empty: [],
  placeholderMismatch: [],
  missingPluralForms: [],
}

describe('the locale check itself', () => {
  const reference: Tree = {
    nav: { home: 'Home', back: 'Back' },
    greeting: 'Hi {{name}}',
    rides_one: '{{count}} ride',
    rides_other: '{{count}} rides',
  }

  it('passes a complete translation', () => {
    const lv: Tree = {
      nav: { home: 'Sākums', back: 'Atpakaļ' },
      greeting: 'Sveiks, {{name}}',
      rides_zero: '{{count}} braucienu',
      rides_one: '{{count}} brauciens',
      rides_other: '{{count}} braucieni',
    }
    expect(compareToReference(reference, lv, 'lv')).toEqual(NO_PROBLEMS)
  })

  it('reports a missing key', () => {
    const lv: Tree = {
      nav: { home: 'Sākums' },
      greeting: 'Sveiks, {{name}}',
      rides_zero: '{{count}} braucienu',
      rides_one: '{{count}} brauciens',
      rides_other: '{{count}} braucieni',
    }
    expect(compareToReference(reference, lv, 'lv').missing).toEqual(['nav.back'])
  })

  it('reports keys English does not have, empty texts and changed placeholders', () => {
    const lv: Tree = {
      nav: { home: '', back: 'Atpakaļ', old: 'Vecs' },
      greeting: 'Sveiks, {{vards}}',
      rides_zero: '{{count}} braucienu',
      rides_one: '{{count}} brauciens',
      rides_other: '{{count}} braucieni',
    }
    const problems = compareToReference(reference, lv, 'lv')
    expect(problems.extra).toEqual(['nav.old'])
    expect(problems.empty).toEqual(['nav.home'])
    expect(problems.placeholderMismatch).toEqual(['greeting'])
  })

  it('requires every plural form the language uses (Russian: one, few, many, other)', () => {
    const ru: Tree = {
      nav: { home: 'Главная', back: 'Назад' },
      greeting: 'Привет, {{name}}',
      rides_one: '{{count}} поездка',
      rides_other: '{{count}} поездки',
    }
    expect(compareToReference(reference, ru, 'ru').missingPluralForms).toEqual([
      'rides_few',
      'rides_many',
    ])
  })
})

const reference = resources[DEFAULT_LANGUAGE].translation as unknown as Tree
const others = Object.keys(resources).filter((code) => code !== DEFAULT_LANGUAGE)

describe('en.json (reference)', () => {
  it('has no empty texts', () => {
    const empty = [...flatten(reference)].filter(([, text]) => text.trim() === '')
    expect(empty).toEqual([])
  })
})

describe.each(others)('%s.json', (code) => {
  const problems = compareToReference(
    reference,
    resources[code].translation as unknown as Tree,
    code,
  )

  it('has every key that en.json has', () => {
    expect(problems.missing).toEqual([])
  })

  it('has no keys that en.json does not have', () => {
    expect(problems.extra).toEqual([])
  })

  it('has no empty texts', () => {
    expect(problems.empty).toEqual([])
  })

  it('keeps the same {{placeholders}} as English', () => {
    expect(problems.placeholderMismatch).toEqual([])
  })

  it('has every plural form the language needs', () => {
    expect(problems.missingPluralForms).toEqual([])
  })
})

describe.each(Object.keys(resources))('%s.json safety texts', (code) => {
  it('always offers 112 in the SOS sheet', () => {
    const sos = resources[code].translation.sos
    expect(sos.call112).toContain('112')
    expect(sos.noteStrong).toContain('112')
  })

  it('is named after a valid language code', () => {
    expect(Intl.getCanonicalLocales(code)).toEqual([code])
  })
})
