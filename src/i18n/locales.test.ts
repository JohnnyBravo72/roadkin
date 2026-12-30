import { describe, expect, it } from 'vitest'
import { resources } from '../test/translations'
import { DEFAULT_LANGUAGE } from './languages'

/**
 * Every language file must match en.json key for key. Adding a language (lt.json, et.json …)
 * runs all of these checks for it automatically.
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

/**
 * Plural forms that cover more than one whole number, e.g. Russian "one" (1, 21, 31 …) or
 * Latvian "zero" (0, 10–20, 30 …). Their texts must show {{count}}: "одна поездка" would be
 * wrong for 21. English "one" is only 1, so "a ride" is fine there.
 */
function sharedPluralForms(code: string): Set<string> {
  const rules = new Intl.PluralRules(code)
  const numbers = new Map<string, number>()
  for (let n = 0; n <= 200; n++) {
    const category = rules.select(n)
    numbers.set(category, (numbers.get(category) ?? 0) + 1)
  }
  return new Set([...numbers].filter(([, count]) => count > 1).map(([category]) => category))
}

/** Texts with {{count}} that are not plural keys: one text for every number. */
function countOutsidePlural(tree: Tree): string[] {
  return [...flatten(tree)]
    .filter(([key, text]) => !PLURAL.test(key) && placeholders(text).includes('count'))
    .map(([key]) => key)
}

interface LocaleProblems {
  missing: string[]
  extra: string[]
  empty: string[]
  placeholderMismatch: string[]
  missingPluralForms: string[]
  countOutsidePlural: string[]
  pluralWithoutCount: string[]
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

  const shared = sharedPluralForms(code)
  const pluralWithoutCount = [...lang.entries()]
    .filter(([key, text]) => {
      const category = PLURAL.exec(key)?.[1]
      return category !== undefined && shared.has(category) && !placeholders(text).includes('count')
    })
    .map(([key]) => key)

  return {
    missing: [...refBases].filter((k) => !langBases.has(k)).sort(),
    extra: [...langBases].filter((k) => !refBases.has(k)).sort(),
    empty: [...lang.entries()].filter(([, text]) => text.trim() === '').map(([k]) => k),
    placeholderMismatch,
    missingPluralForms: missingPluralForms.sort(),
    countOutsidePlural: countOutsidePlural(other),
    pluralWithoutCount: pluralWithoutCount.sort(),
  }
}

const NO_PROBLEMS: LocaleProblems = {
  missing: [],
  extra: [],
  empty: [],
  placeholderMismatch: [],
  missingPluralForms: [],
  countOutsidePlural: [],
  pluralWithoutCount: [],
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

  it('passes a complete Russian translation', () => {
    const ru: Tree = {
      nav: { home: 'Главная', back: 'Назад' },
      greeting: 'Привет, {{name}}',
      rides_one: '{{count}} поездка',
      rides_few: '{{count}} поездки',
      rides_many: '{{count}} поездок',
      rides_other: '{{count}} поездки',
    }
    expect(compareToReference(reference, ru, 'ru')).toEqual(NO_PROBLEMS)
  })

  it('reports a count in a text that is not a plural key', () => {
    const lv: Tree = {
      nav: { home: 'Sākums', back: 'Atpakaļ' },
      greeting: 'Sveiks, {{name}}',
      rides_zero: '{{count}} braucienu',
      rides_one: '{{count}} brauciens',
      rides_other: '{{count}} braucieni',
      waiting: 'Gaida: {{count}}',
    }
    expect(compareToReference(reference, lv, 'lv').countOutsidePlural).toEqual(['waiting'])
  })

  it('reports a plural form that also stands for other numbers but hides the count', () => {
    // Russian "one" is also 21, 31 …; English "one" is only 1, so "a ride" is fine there.
    const ru: Tree = {
      nav: { home: 'Главная', back: 'Назад' },
      greeting: 'Привет, {{name}}',
      rides_one: 'одна поездка',
      rides_few: '{{count}} поездки',
      rides_many: '{{count}} поездок',
      rides_other: '{{count}} поездки',
    }
    expect(compareToReference(reference, ru, 'ru').pluralWithoutCount).toEqual(['rides_one'])
    const en: Tree = { ...reference, rides_one: 'a ride' }
    expect(compareToReference(reference, en, 'en').pluralWithoutCount).toEqual([])
  })
})

const reference = resources[DEFAULT_LANGUAGE].translation as unknown as Tree
const others = Object.keys(resources).filter((code) => code !== DEFAULT_LANGUAGE)

describe('en.json (reference)', () => {
  it('has no empty texts', () => {
    const empty = [...flatten(reference)].filter(([, text]) => text.trim() === '')
    expect(empty).toEqual([])
  })

  it('puts every {{count}} in a plural key (_one, _other)', () => {
    expect(countOutsidePlural(reference)).toEqual([])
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

  it('puts every {{count}} in a plural key', () => {
    expect(problems.countOutsidePlural).toEqual([])
  })

  it('shows {{count}} in every plural form that stands for more than one number', () => {
    expect(problems.pluralWithoutCount).toEqual([])
  })
})

/**
 * On screen the product word is Friends / Draugi / Друзья (D12). "Kin" stays only in the app's
 * name (the wordmark's second half) and the sign-in line "Find your kin.", a play on it. Keys,
 * database codes and code names keep kin.
 */
const KIN_ALLOWED = new Set(['app.brandKin', 'screens.signIn.heroAccent'])

describe.each(Object.keys(resources))('%s.json wording', (code) => {
  const texts = () => [...flatten(resources[code].translation as unknown as Tree)]

  it('says Friends, never Kin, outside the app name and the sign-in line (D12)', () => {
    const kin = texts()
      .filter(([key, text]) => !KIN_ALLOWED.has(key) && /\bkin\b/i.test(text))
      .map(([key, text]) => `${key}: ${text}`)
    expect(kin).toEqual([])
  })

  it('calls the fifth tab Pitstop, never Apex (D40)', () => {
    const apex = texts()
      .filter(([, text]) => /\bapex\b/i.test(text))
      .map(([key, text]) => `${key}: ${text}`)
    expect(apex).toEqual([])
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
